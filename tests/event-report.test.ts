import { expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  decodeReport,
  publicReport,
  reportFieldValue,
  reportFromForm,
  reportStats,
  reportSections,
  reportFromSections,
  defaultReportSections,
} from "../lib/event-report";
import { EventReportDetail, EventReportPreview } from "../lib/public-event-report";
import { validateRecord } from "../lib/schema";

const now = "2026-12-24T15:00";
const past = "2026-10-23T18:00";
const future = "2027-01-01T18:00";
const event = {
  title: "Test workshop",
  slug: "test-workshop",
  venue: "Hall",
  description: "Talk",
  starts: "2026-10-23T13:00",
  ends: past,
  mode: "None",
  published: "yes",
};

it("normalises structured report fields and preserves approximate verified counts", () => {
  const report = reportFromForm(
    {
      reportPublished: "yes",
      report_format: "  Workshop  ",
      report_participants: "120",
      report_teams: "20–22",
      report_teamSize: "2–4",
      report_audience: "~100",
      report_speakers: "Person One | Facilitator\n\nPerson Two",
      report_judges: "Judge One | Panel",
      report_results: "Winner | Team A\nRunner-up | Team B",
      report_highlights: "First point\r\n Second point\n ",
      report_evaluation: "4–5 minutes for presenting.",
    },
    past,
    now,
  )!;
  expect(report.format).toBe("Workshop");
  expect(report.evaluation).toBe("4–5 minutes for presenting.");
  expect(report.highlights).toEqual(["First point", "Second point"]);
  expect(report.speakers).toEqual([{ name: "Person One", role: "Facilitator" }, { name: "Person Two" }]);
  expect(report.results).toEqual([
    { position: "Winner", recipient: "Team A" },
    { position: "Runner-up", recipient: "Team B" },
  ]);
  expect(reportStats(report).map((item) => item.value)).toEqual(["120", "20–22", "2–4", "~100"]);
  expect(reportFieldValue(report, "results")).toBe("Winner | Team A\nRunner-up | Team B");
  expect(reportFieldValue(report, "speakers")).toBe("Person One | Facilitator\nPerson Two");
  const data = { ...event, report: JSON.stringify(report) };
  expect(() => validateRecord("events", data)).not.toThrow();
  expect(publicReport(data, now)).toEqual(report);
});

it("keeps reports private by default and outside the finished published event boundary", () => {
  expect(() => validateRecord("events", event)).not.toThrow();
  expect(publicReport(event, now)).toBeUndefined();
  const draft = reportFromForm({ report_summary: "Confidential draft" }, past, now)!;
  expect(draft.published).toBe(false);
  const data = { ...event, report: JSON.stringify(draft) };
  expect(reportSections(decodeReport(data)!)[0].body).toBe("Confidential draft");
  expect(publicReport(data, now)).toBeUndefined();
  const published = { ...data, report: JSON.stringify({ ...draft, published: true }) };
  expect(publicReport({ ...published, published: "" }, now)).toBeUndefined();
  expect(publicReport({ ...published, ends: future }, now)).toBeUndefined();
  expect(reportSections(publicReport(published, now)!)[0].body).toBe("Confidential draft");
  expect(reportFromForm({}, past, now)).toBeUndefined();
  expect(publicReport({ ...event, report: "invalid" }, now)).toBeUndefined();
  expect(() => validateRecord("events", { ...event, report: "invalid" })).toThrow();
});

it("rejects invalid counts, oversized lists and malformed awards before publication", () => {
  for (const count of ["-1", "100 people", "22–20", "1000000", "12.5"]) {
    expect(() => reportFromForm({ report_participants: count }, past, now)).toThrow(
      /Actual participants/,
    );
  }
  expect(() => reportFromForm({ report_results: "Winner only" }, past, now)).toThrow(/Results/);
  expect(() => reportFromForm({ report_speakers: "Name | Role | Extra" }, past, now)).toThrow(
    /vertical bar/,
  );
  expect(() =>
    reportFromForm({ report_highlights: Array(13).fill("point").join("\n") }, past, now),
  ).toThrow(/Key highlights/);
  expect(() => reportFromForm({ report_summary: "x".repeat(1801) }, past, now)).toThrow(
    /Post-event overview/,
  );
  expect(() => reportFromForm({ reportPublished: "yes" }, past, now)).toThrow(/Add report details/);
  expect(() =>
    reportFromForm({ reportPublished: "yes", report_summary: "Premature" }, future, now),
  ).toThrow(/must have ended/);
});

it("renders only populated sections and escapes report text without HTML injection", () => {
  const report = reportFromForm(
    {
      reportPublished: "yes",
      report_participants: "120",
      report_highlights: "<script>alert(1)</script>",
      report_results: "Winner | Team A",
    },
    past,
    now,
  )!;
  const html = renderToStaticMarkup(createElement(EventReportDetail, { report }));
  expect(html).toContain("Event highlights");
  expect(html).toContain("Results &amp; recognition");
  expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  expect(html).not.toContain("<script>");
  expect(html).not.toContain("Judges");
  expect(html).not.toContain("Audience");
  const preview = renderToStaticMarkup(
    createElement(EventReportPreview, { report, slug: "test-workshop" }),
  );
  expect(preview).toContain("/events/test-workshop#event-highlights");
  expect(preview).not.toContain("Team A");
});

function sectionForm(sections: {title: string; type: string; body: string}[]) {
  const form = new FormData();
  for (const section of sections) {
    form.append("reportSectionTitle", section.title);
    form.append("reportSectionType", section.type);
    form.append("reportSectionBody", section.body);
  }
  return form;
}

it("allows any title, display type and order, including removing all defaults", () => {
  expect(defaultReportSections.map((s) => s.title)).toEqual(["Overview", "Participants", "Highlights"]);
  const rows = [
    {title: "Winning teams", type: "list", body: "Team A\nTeam B"},
    {title: "Pitches", type: "stat", body: "20–22"},
    {title: "Next steps", type: "paragraph", body: "Follow up with mentors."},
    {title: "Empty section", type: "paragraph", body: ""},
  ];
  const report = reportFromSections({reportPublished: "yes"}, sectionForm(rows), past, now);
  expect(report.sections).toEqual(rows);
  const data = { ...event, report: JSON.stringify(report) };
  expect(() => validateRecord("events", data)).not.toThrow();
  expect(publicReport(data, now)).toEqual(report);
  const html = renderToStaticMarkup(createElement(EventReportDetail, { report }));
  expect(html.indexOf("Winning teams")).toBeLessThan(html.indexOf("Pitches"));
  expect(html.indexOf("Pitches")).toBeLessThan(html.indexOf("Next steps"));
  expect(html).not.toContain("Empty section");
  const empty = reportFromSections({}, sectionForm([]), past, now);
  expect(decodeReport({...event, report: JSON.stringify(empty)})).toEqual(empty);
  expect(reportSections(empty)).toEqual([]);
  expect(publicReport({...event, report: JSON.stringify(empty)}, now)).toBeUndefined();
});

it("converts all populated legacy fields for editing without changing the original record", () => {
  const old = reportFromForm({
    report_summary: "Overview", report_speakers: "Person | Mentor",
    report_results: "Winner | Team A", report_teams: "20–22", report_outcomes: "Learning",
  }, past, now)!;
  const json = JSON.stringify(old);
  const saved = decodeReport({...event, report: json})!;
  const sections = reportSections(saved);
  expect(sections).toEqual([
    {title: "Post-event overview", type: "paragraph", body: "Overview"},
    {title: "Teams", type: "stat", body: "20–22"},
    {title: "Speakers / facilitators", type: "list", body: "Person | Mentor"},
    {title: "Results and recognition", type: "list", body: "Winner | Team A"},
    {title: "Learning outcomes", type: "list", body: "Learning"},
  ]);
  expect(JSON.stringify(saved)).toBe(json);
  expect(reportFromSections({}, sectionForm(sections), past, now).sections).toEqual(sections);
});

it("rejects malformed flexible submissions and keeps publication gated", () => {
  const row = {title: "New section", type: "paragraph", body: "<script>alert(1)</script>"};
  const f = sectionForm([row]);
  expect(() => reportFromSections({reportPublished: "yes"}, f, future, now)).toThrow(/must have ended/);
  expect(() => reportFromSections({reportPublished: "yes"}, sectionForm([]), past, now)).toThrow(/Add report details/);
  expect(() => reportFromSections({}, sectionForm([{...row, title: ""}]), past, now)).toThrow(/section 1/);
  expect(() => reportFromSections({}, sectionForm([{...row, type: "html"}]), past, now)).toThrow(/section 1/);
  expect(() => reportFromSections({}, sectionForm([{...row, type: "stat", body: "line\nline"}]), past, now)).toThrow(/section 1/);
  expect(() => reportFromSections({}, sectionForm(Array(25).fill(row)), past, now)).toThrow(/maximum 24/);
  f.append("reportSectionTitle", "misaligned");
  expect(() => reportFromSections({}, f, past, now)).toThrow(/Invalid report sections/);
  expect(() => reportFromSections({}, sectionForm([{...row, body: "x".repeat(10001)}]), past, now)).toThrow(/section 1/);
  const report = reportFromSections({reportPublished: "yes"}, sectionForm([row]), past, now);
  const html = renderToStaticMarkup(createElement(EventReportDetail, { report }));
  expect(html).toContain("&lt;script&gt;");
  expect(html).not.toContain("<script>");
});
