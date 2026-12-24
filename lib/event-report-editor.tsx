import {
  decodeReport,
  defaultReportSections,
  reportSections,
  reportSectionRows,
  REPORT_MAX_SECTIONS,
  REPORT_MAX_BODY,
  type ReportSection,
} from "./event-report";
import type { Data } from "./db";
import { Field } from "./ui";

function SectionRow({ section }: { section: ReportSection }) {
  return (
    <fieldset className="report-section-row" data-report-row="">
      <legend>Report section</legend>
      <div className="report-section-top">
        <label>
          Section title
          <input name="reportSectionTitle" defaultValue={section.title} maxLength={120} placeholder="e.g. Winners" />
        </label>
        <label>
          Display as
          <select name="reportSectionType" defaultValue={section.type}>
            <option value="paragraph">Text</option>
            <option value="list">Bullet points</option>
            <option value="stat">Statistic</option>
          </select>
        </label>
      </div>
      <label>
        Content
        <textarea name="reportSectionBody" defaultValue={section.body} rows={3} maxLength={REPORT_MAX_BODY} />
      </label>
      <small data-report-hint="">For bullet points, enter one item per line. A statistic is a short single-line value.</small>
      <div className="report-section-actions">
        <button type="button" data-report-move="up" disabled aria-label="Move section up">↑</button>
        <button type="button" data-report-move="down" disabled aria-label="Move section down">↓</button>
        <button type="button" data-report-remove="" disabled>Remove section</button>
      </div>
    </fieldset>
  );
}

export function EventReportEditor({ data, retry }: { data: Data; retry?: URLSearchParams }) {
  const report = decodeReport(data);
  const restored = retry?.get("reportEdit") === "yes" && retry.get("reportLayout") === "sections";
  const published = restored ? retry?.get("reportPublished") === "yes" : report?.published;
  const sections = restored && retry ? reportSectionRows(retry) : report ? reportSections(report) : defaultReportSections;
  return (
    <details className="event-report-editor" open={!!report || restored} data-report-builder="" data-report-max={REPORT_MAX_SECTIONS}>
      <summary>
        Post-event report
        <small>{published ? "Marked for publication" : "Optional"}</small>
      </summary>
      <input type="hidden" name="reportEdit" value="yes" />
      <input type="hidden" name="reportLayout" value="sections" />
      <p>Choose your own sections. Rename, reorder or remove any of them. Only filled sections appear publicly.</p>
      <div data-report-list="">
        {sections.map((section, index) => (
          <SectionRow key={JSON.stringify([section.title, section.type, index])} section={section} />
        ))}
      </div>
      <button type="button" className="btn outline" data-report-add="" disabled>+ Add section</button>
      <small role="status" data-report-status="" aria-live="polite" />
      <fieldset hidden disabled data-report-template="">
        <SectionRow section={{ title: "", type: "paragraph", body: "" }} />
      </fieldset>
      <noscript><p>Enable JavaScript to add, remove or reorder sections. You can still edit the existing fields.</p></noscript>
      <Field
        name="reportPublished"
        label="Publish event report with permission"
        type="checkbox"
        value={published ? "yes" : ""}
        required={false}
        help="Unchecked saves privately. Only approved information should be published after the event ends. Add approved photos through the gallery below."
      />
    </details>
  );
}
