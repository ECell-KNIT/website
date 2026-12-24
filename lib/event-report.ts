import { z } from "zod";
import { check } from "./core";
import type { Data } from "./db";

// JSON inside the existing string-valued event record. Keep old records valid,
// and never confuse manually verified historical totals with registration capacity.
const small = (max: number) => z.string().trim().min(1).max(max);
const long = (max: number) => small(max).optional();
const numberLabel = z
  .string()
  .regex(/^[~≈]?\d{1,6}(?:[-–]\d{1,6})?$/)
  .refine((value) => {
    const [a, b] = value.replace(/^[~≈]/, "").split(/[-–]/).map(Number);
    return b === undefined || a <= b;
  }, "Use an increasing range.")
  .optional();
const bulletList = (max: number, count = 12) => z.array(small(max)).min(1).max(count).optional();
const people = z
  .array(z.strictObject({ name: small(120), role: long(180) }))
  .min(1)
  .max(24)
  .optional();
const awards = z
  .array(z.strictObject({ position: small(80), recipient: small(180) }))
  .min(1)
  .max(20)
  .optional();

export const eventReportSchema = z.strictObject({
  published: z.boolean(),
  format: long(120),
  category: long(160),
  organizers: long(320),
  target: long(180),
  participants: numberLabel,
  teams: numberLabel,
  teamSize: numberLabel,
  audience: numberLabel,
  summary: long(1800),
  objectives: bulletList(300),
  sessions: bulletList(600),
  speakers: people,
  judges: people,
  evaluation: long(1800),
  tools: bulletList(240, 20),
  highlights: bulletList(300),
  results: awards,
  outcomes: bulletList(300),
  significance: long(1800),
});
export type EventReport = z.infer<typeof eventReportSchema>;
type Key = Exclude<keyof EventReport, "published">;
type FieldKind = "text" | "area" | "lines" | "people" | "awards";
type ReportField = { key: Key; label: string; max: number; type: FieldKind; help?: string };
const countHelp =
  "Use a count, approximate count or range: 120, ~100 or 20–22. Leave unknown figures blank.";
const listHelp = "One item per line. Leave blank if not applicable.";
const personHelp =
  "One person per line: Name | role or affiliation (role optional). Publish only with permission.";
export const reportGroups: { title: string; fields: ReportField[] }[] = [
  {
    title: "Event particulars",
    fields: [
      {
        key: "format",
        label: "Event format",
        type: "text",
        max: 120,
        help: "Example: Hands-on workshop or pitching competition.",
      },
      {
        key: "category",
        label: "Event category",
        type: "text",
        max: 160,
        help: "Example: AI, entrepreneurship and innovation.",
      },
      { key: "organizers", label: "Organised by / collaborators", type: "text", max: 320 },
      {
        key: "target",
        label: "Target participants",
        type: "text",
        max: 180,
        help: "Example: First- and second-year students.",
      },
      {
        key: "summary",
        label: "Post-event overview",
        type: "area",
        max: 1800,
        help: "A concise summary of what actually happened.",
      },
    ],
  },
  {
    title: "Participation",
    fields: [
      { key: "participants", label: "Actual participants", type: "text", max: 14, help: countHelp },
      { key: "teams", label: "Participating teams", type: "text", max: 14, help: countHelp },
      {
        key: "teamSize",
        label: "Actual members per team",
        type: "text",
        max: 14,
        help: "Example: 2–4. This is not the registration team-size setting.",
      },
      { key: "audience", label: "Audience attendance", type: "text", max: 14, help: countHelp },
    ],
  },
  {
    title: "Programme and recognition",
    fields: [
      { key: "objectives", label: "Event objectives", type: "lines", max: 3612, help: listHelp },
      {
        key: "sessions",
        label: "Sessions and proceedings",
        type: "lines",
        max: 7212,
        help: "One session or activity per line; include timing or topic where useful.",
      },
      { key: "speakers", label: "Speakers / facilitators", type: "people", max: 7296, help: personHelp },
      { key: "judges", label: "Judges / evaluation panel", type: "people", max: 7296, help: personHelp },
      {
        key: "evaluation",
        label: "Evaluation and judging criteria",
        type: "area",
        max: 1800,
        help: "Optional: evaluation process, presentation and questioning format, or criteria. Do not include private scores.",
      },
      { key: "tools", label: "Tools / technologies / topics", type: "lines", max: 4820, help: listHelp },
      {
        key: "results",
        label: "Results and recognition",
        type: "awards",
        max: 5280,
        help: "One award per line: Position | Team or recipient. Example: Winner | Hybrid Trio. Use verified results and permission.",
      },
    ],
  },
  {
    title: "Learning and impact",
    fields: [
      { key: "highlights", label: "Key highlights", type: "lines", max: 3612, help: listHelp },
      { key: "outcomes", label: "Learning outcomes", type: "lines", max: 3612, help: listHelp },
      { key: "significance", label: "Significance and impact", type: "area", max: 1800 },
    ],
  },
];
const defs = reportGroups.flatMap((group) => group.fields);
export const reportName = (key: Key) => "report_" + key;

export function hasReportContent(report: EventReport) {
  return defs.some(({ key }) => !!report[key]);
}

export function decodeReport(data: Data): EventReport | undefined {
  if (!data.report) return;
  // The stored record schema also checks this. Fail closed if a report is invalid.
  try {
    const r = eventReportSchema.safeParse(JSON.parse(data.report));
    return r.success && hasReportContent(r.data) ? r.data : undefined;
  } catch {
    return;
  }
}

export function publicReport(data: Data, now: string) {
  if (data.published !== "yes" || data.ends > now) return;
  const report = decodeReport(data);
  if (report?.published) return report;
}

// A blank report is removed entirely. Draft content, verified counts, and
// publication are submitted as normal signed form fields in the event editor.
export function reportFromForm(fields: Data, ends: string, now: string): EventReport | undefined {
  const published = fields.reportPublished === "yes";
  check(!fields.reportPublished || published, "Invalid report publication setting.", 400);
  const candidate: Record<string, unknown> = { published };
  for (const { key, type, max, label } of defs) {
    const value = (fields[reportName(key)] || "").trim();
    if (!value) continue;
    check(value.length <= max, "Check the field “" + label + "”.", 400);
    if (type === "text" || type === "area") {
      candidate[key] = value;
      continue;
    }
    const lines = value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (!lines.length) continue;
    if (type === "lines") candidate[key] = lines;
    else {
      candidate[key] = lines.map((line) => {
        const parts = line.split("|").map((part) => part.trim());
        check(parts.length <= 2, "Use one vertical bar per entry in “" + label + "”.", 400);
        const [first, second] = parts;
        return type === "people"
          ? { name: first, ...(second ? { role: second } : {}) }
          : { position: first, recipient: second || "" };
      });
    }
  }
  const parsed = eventReportSchema.safeParse(candidate);
  if (!parsed.success) {
    const label = defs.find(({ key }) => key === parsed.error.issues[0]?.path[0])?.label;
    check(false, "Check the event report" + (label ? " field “" + label + "”" : "") + ".", 400);
  }
  if (published) {
    check(ends <= now, "The event must have ended before publishing its report.", 400);
    check(hasReportContent(parsed.data), "Add report details before publishing.", 400);
  }
  return hasReportContent(parsed.data) ? parsed.data : undefined;
}

export function reportFieldValue(report: EventReport | undefined, key: Key) {
  const value = report?.[key];
  if (!value) return "";
  if (typeof value === "string") return value;
  return value
    .map((entry) =>
      typeof entry === "string"
        ? entry
        : "name" in entry
          ? [entry.name, entry.role].filter(Boolean).join(" | ")
          : entry.position + " | " + entry.recipient,
    )
    .join("\n");
}

export function reportStats(report: EventReport) {
  return [
    { label: "Participants", value: report.participants },
    { label: "Teams", value: report.teams },
    { label: "Members per team", value: report.teamSize },
    { label: "Audience", value: report.audience },
  ].filter((stat): stat is { label: string; value: string } => !!stat.value);
}
