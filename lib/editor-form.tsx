import { EventOperations } from "./event-operations";
import { questions as registrationQuestions } from "./registration-fields";
import { RegistrationBuilder } from "./registration-builder";
import { EventReportEditor } from "./event-report-editor";
import { decodeReport } from "./event-report";
import { EventReportDetail } from "./public-event-report";
import { functionsMode, queuedPdf } from "./provider";
import { can } from "./auth";
import {
  inbox,
  isSetting,
  photos,
  catalog,
  controller,
  branches,
  questions,
  rolesOf,
  state,
  labelOf,
  type Question,
} from "./catalog";
import { sql, list, type Item } from "./db";
import { Field, Form, type View, image } from "./ui";
import { galleryBadge } from "./manage";
import { ist, local } from "./core";
export function Buttons() {
  return (
    <div className="moves">
      <button type="button" data-move="-1" aria-label="Move up">
        ↑
      </button>
      <button type="button" data-move="1" aria-label="Move down">
        ↓
      </button>
    </div>
  );
}
function Repeat({ type, values }: { type: "role" | "question"; values: (string | Question)[] }) {
  function row(value?: string | Question) {
    const q = typeof value === "object" ? value : undefined;
    return (
      <fieldset draggable data-row="" key={q?.prompt || String(value)}>
        <legend>{type === "role" ? "Post" : "Question"}</legend>
        {type === "role" ? (
          <Field name="roleName" label="Post name" value={String(value || "")} />
        ) : (
          <>
            <Field name="prompt" label="Question" value={q?.prompt} />
            <Field
              name="answerType"
              label="Answer type"
              options={["Short text", "Long text", "Single choice"]}
              value={q?.type || "Long text"}
            />
            <Field
              name="need"
              label="Response"
              options={["Required", "Optional"]}
              value={q?.required === false ? "Optional" : "Required"}
            />
            <Field
              name="max"
              label="Character limit (1–1500)"
              value={String(q?.max || 1500)}
              type="number"
            />
            <Field
              name="choices"
              label="Choices, separated by commas"
              value={q?.choices.join(", ")}
              required={false}
              max={5000}
            />
          </>
        )}
        <Buttons />
        <button type="button" data-remove="">
          Remove {type}
        </button>
      </fieldset>
    );
  }
  return (
    <section data-repeat="">
      <div data-sort="">{values.map(row)}</div>
      <fieldset hidden disabled data-template="">
        {row()}
      </fieldset>
      <button type="button" disabled data-add="">
        Add {type}
      </button>
    </section>
  );
}
function facts(item: Item, editing: boolean, privateAnswers: boolean) {
  const data = { ...item.d };
  if (editing) {
    delete data.note;
    delete data.internal;
    delete data.status;
    delete data.slot;
  }
  for (const k of [
    "tracking",
    "presentation",
    "answers",
    "ticket",
    "thumb",
    "photo",
    "pdf",
    "roles",
    "questions",
    "people",
    "report",
  ])
    delete data[k];
  return (
    <dl>
      {Object.entries({
        ...data,

      }).map(([k, s]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{["slot", "checked"].includes(k) ? ist(s) : s}</dd>
        </div>
      ))}
      {privateAnswers && Object.entries(JSON.parse(item.d.answers || "{}") as Record<string,string>).map(([label, answer]) =>
        <div key={"answer-"+label}><dt>{label}</dt><dd>{answer}</dd></div>)}
      {privateAnswers && item.d.presentation && <div><dt>Unscanned attachment</dt>
        <dd><a className="textlink" href={"/download/"+item.id+"?deck=1"}>Download presentation</a>
        <p>Scan before opening. Keep macros disabled.</p></dd></div>}
      <dt>Received</dt>
      <dd>{ist(item.created)}</dd>
    </dl>
  );
}
function Upload({ gallery = false, pdf = false }) {
  if (pdf && functionsMode() && !process.env.CLAMAV_HOST?.trim() && !queuedPdf())
    return <p>PDF scanning is offline. Use an HTTPS resource link instead.</p>;
  return (
    <label>
      {gallery ? "Add gallery photo" : pdf ? "Resource PDF" : "Image"}
      <input
        name={gallery ? "gallery" : "asset"}
        type="file"
        accept={pdf ? "application/pdf" : "image/jpeg,image/png,image/webp"}
      />
      {pdf && queuedPdf() ? (
        <small>Up to 4 MB. Public resources only. GitHub Actions temporarily processes the file.
          Uploading saves a private draft, including when replacing a published PDF.
          Reload after scanning, then review and publish.</small>
      ) : (
        <small>Up to 5 MB{!pdf && " · JPEG, PNG or WebP · 16 megapixels"}</small>
      )}
    </label>
  );
}
const box = (name: string, label: string, value?: string) => (
  <Field name={name} label={label} type="checkbox" value={value} required={false} />
);
export async function editor(v: View, k: string, item?: Item) {
  const a = v.admin!,
    d = item?.d || v.site[k] || {},
    edit =
      can(a, k, item || isSetting(k) ? "edit" : "create") &&
      d.status !== "Withdrawn" &&
      k !== "attendance";
  const suffix = k + ":" + (item ? item.id + ":" + item.revision : "new");
  const retry = v.draft?.op === "admin:save:" + suffix ? v.draft.fields : undefined;
  const action = (name: string, button: string, danger = false) => (
    <Form v={v} op={"admin:" + name + ":" + suffix} button={button} danger={danger} />
  );
  const addCategory = k === "resources" && can(a, "categories", "create");
  const fields = await Promise.all(
    (catalog[k] || []).map(async ([name, label, spec = "text", max, help, condition]) => {
      const type = typeof spec === "string" ? spec.replace("?", "") : "select";
      let options: string[] | Record<string, string> | undefined = Array.isArray(spec)
        ? spec
        : type === "branch"
          ? branches(v.site)
          : undefined;
      if (["categories", "events", "people"].includes(type)) {
        const choices = await list(
          type,
          type === "events" || !can(a, type) ? sql`d->>'published'='yes'` : sql`true`,
        );
        if (type === "people")
          return (
            <fieldset key={name}>
              <legend>{label}</legend>
              {choices.map((c) => (
                <div key={c.id}>
                  {box("person" + c.id, c.d.name, d.people?.includes(c.id) ? "yes" : "")}
                </div>
              ))}
            </fieldset>
          );
        options = Object.fromEntries(choices.map((c) => [c.id, labelOf(c)]));
        if (type === "categories") {
          if (addCategory) options.new = "+ Add Category";
          else if (!choices.length) help = "Ask a category editor to publish a category first.";
        }
      }
      return (
        <div key={name} data-condition={condition}>
          <Field
            name={name}
            value={["event", "category"].includes(name) ? item?.parent || "" : d[name]}
            label={label}
            type={["slug", "positive", "integer", "year"].includes(type) ? "text" : type}
            max={max ?? (type === "url" ? 2048 : 180)}
            required={type !== "checkbox" && !(typeof spec === "string" && spec.endsWith("?"))}
            options={options}
            help={help}
          />
          {name === "category" && addCategory && (
            <fieldset data-new-category="">
              <legend>For + Add Category only</legend>
              <Field name="categoryName" label="New category name" max={120} required={false} />
              {box("publishCategory", "Publish this category with permission")}
              <small>Without this permission the category stays a draft. Only published categories appear on the Resources page.</small>
            </fieldset>
          )}
        </div>
      );
    }),
  );
  let registration = registrationQuestions(d.registrationForm);
  if (k === "events" && retry?.has("registrationForm")) {
    try { registration = registrationQuestions(retry.get("registrationForm") || "[]"); }
    catch { /* A malformed draft must not replace saved questions. */ }
  }
  const talkFields = new Set(["etalk", "speaker", "speakerRole", "speakerBio", "recording"]);
  const isTalkField = (field: (typeof fields)[number]) => talkFields.has(String(field.key));
  const gallery = k === "events" && item ? await list("gallery", sql`parent=${item.id}`) : [];
  const readOnlyReport = k === "events" && !edit ? decodeReport(d) : undefined;
  const transition: Record<string, string> = {
    Draft: d.starts > local() ? "Schedule" : "Open round",
    Scheduled: "Return to draft",
    Open: "Close now",
    Closed: "Release results",
  };
  return (
    <>
      <h2>{item && !isSetting(k) ? labelOf(item) : isSetting(k) ? "Settings" : "New entry"}</h2>
      {item && !isSetting(k) && <p className="notice">{state(item)}</p>}
      {item && (inbox.includes(k) || !edit) && facts(item, edit, k !== "attendance" || can(a, k, "export"))}
      {readOnlyReport && (
        <>
          <p className="notice">{readOnlyReport.published ? "Report marked for publication" : "Private draft report"}</p>
          <EventReportDetail report={readOnlyReport} />
        </>
      )}
      {edit && (
        <Form
          v={v}
          className="panel editor"
          upload={photos.includes(k) || k === "resources"}
          op={"admin:save:" + suffix}
          button={k === "rounds" && !item ? "Save draft" : "Save changes"}
        >
          <small>* required</small>
          <section data-controller={controller(k)}>
            {k === "events" ? fields.filter((field) => !isTalkField(field)) : fields}
            {k === "events" && <div data-condition="Internal">
              <RegistrationBuilder initial={registration} />
            </div>}
          </section>
          {k === "events" && (
            <details open={Boolean(d.etalk || retry?.get("etalk"))}>
              <summary>E-Talks speaker and recording</summary>
              {fields.filter(isTalkField)}
            </details>
          )}
          {k === "rounds" && (
            <>
              <h3>Posts</h3>
              <Repeat type="role" values={retry?.getAll("roleName") ?? (item ? rolesOf(d) : [""])} />
              <h3>Questions</h3>
              <Repeat
                type="question"
                values={
                  retry
                    ? retry.getAll("prompt").map((prompt, i) => ({
                        prompt,
                        type: retry.getAll("answerType")[i] as Question["type"],
                        required: retry.getAll("need")[i] === "Required",
                        max: Number(retry.getAll("max")[i]),
                        choices: [retry.getAll("choices")[i] || ""],
                      }))
                    : questions(d)
                }
              />
            </>
          )}
          {(photos.includes(k) || k === "resources") && (
            <fieldset>
              {item && image(item, "Current image")}
              {d.pdf && <a href={"/images/" + d.pdf}>Current PDF</a>}
              {d.pendingPdf && <p>Download and publication are disabled until scanning finishes.</p>}
              {d.rejectedPdf && <p>The PDF was removed. Choose a different PDF or enter a link.</p>}
              {(d.photo || d.pdf || d.pendingPdf) && box("clear", "Remove current file")}
              <Upload pdf={k === "resources"} />
            </fieldset>
          )}
          {k === "events" && (
            <>
              <EventReportEditor data={d} retry={retry} />
              <h3>Gallery</h3>
              {gallery.map((g) => (
                <fieldset key={g.id}>
                  {image(g, "Gallery preview")}
                  <small>{galleryBadge(item!, g)}</small>
                  <Field
                    name={"caption" + g.id}
                    label="Caption"
                    max={240}
                    required={false}
                    value={g.d.caption}
                  />
                  {box("show" + g.id, "Publish photo", g.d.published)}
                  {can(a, k, "delete") && box("remove" + g.id, "Delete photo")}
                </fieldset>
              ))}
              <fieldset>
                <Upload gallery />
                <Field name="caption" label="New caption" required={false} max={240} />
                {box("show", "Publish after event")}
              </fieldset>
            </>
          )}
        </Form>
      )}
      {item && k === "events" && <EventOperations v={v} event={item} />}
      <div className="actions">
        {item &&
          k === "attendance" &&
          can(a, k, "edit") &&
          d.status === "Attended" &&
          !d.certificate &&
          action("undo", "Undo check-in", true)}
        {item &&
          edit &&
          k === "rounds" &&
          transition[state(item)] &&
          action("transition", transition[state(item)], true)}
        {item &&
          edit &&
          k === "posts" &&
          can(a, k, "export") &&
          (d.sent ? (
            <p>Newsletter queued {ist(d.sent)}</p>
          ) : (
            state(item) === "Published" && action("send", "Send to subscribers", true)
          ))}
        {item &&
          !isSetting(k) &&
          can(a, k, "delete") &&
          !["attendance", "reports"].includes(k) &&
          !(k === "events" && a.role === "director") &&
          action("delete", "Delete entry", true)}
      </div>
    </>
  );
}
