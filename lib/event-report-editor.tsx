import { decodeReport, reportFieldValue, reportGroups, reportName } from "./event-report";
import type { Data } from "./db";
import { Field } from "./ui";

export function EventReportEditor({ data, retry }: { data: Data; retry?: URLSearchParams }) {
  const report = decodeReport(data);
  const restored = retry?.get("reportEdit") === "yes";
  const published = restored ? retry?.get("reportPublished") === "yes" : report?.published;
  return (
    <details className="event-report-editor" open={!!report || restored}>
      <summary>
        Post-event report
        <small>{published ? "Marked for publication" : report || restored ? "Draft" : "Optional"}</small>
      </summary>
      <input type="hidden" name="reportEdit" value="yes" />
      <p>
        Enter verified highlights and results instead of uploading a report document. Photos can be added
        in the gallery below. Leave unknown or irrelevant fields blank.
      </p>
      <p className="muted">
        Only include information approved for public sharing. Do not include roll numbers, contact
        details, private feedback or judging sheets.
      </p>
      {reportGroups.map((group) => (
        <fieldset key={group.title}>
          <legend>{group.title}</legend>
          <div className={group.title === "Participation" ? "event-report-editor-counts" : undefined}>
            {group.fields.map(({ key, label, type, max, help }) => (
              <Field
                key={key}
                name={reportName(key)}
                label={label}
                type={type === "text" ? "text" : "area"}
                value={restored ? retry?.get(reportName(key)) || "" : reportFieldValue(report, key)}
                max={max}
                help={help}
                required={false}
              />
            ))}
          </div>
        </fieldset>
      ))}
      <Field
        name="reportPublished"
        label="Publish event report with permission"
        type="checkbox"
        value={published ? "yes" : ""}
        required={false}
        help="Unchecked saves a private draft. The report is visible only when this event is published and has ended. Clear all fields and uncheck to remove it."
      />
    </details>
  );
}
