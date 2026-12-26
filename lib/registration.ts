import { unzipSync } from "fflate";
import { z } from "zod";
import { check, sign } from "./core";
import { one, sql, type Data } from "./db";
import { hasOptions, questions, type Question } from "./registration-fields";

export function registrationSpec(raw: string) {
  let items: Question[];
  try {
    items = questions(raw);
  } catch {
    check(false, "Use up to 20 questions. Check titles and option lengths.", 400);
  }
  const labels = new Set<string>();
  for (const q of items) {
    const label = q.label.toLowerCase();
    check(
      !["__proto__", "constructor", "prototype"].includes(label) && !labels.has(label),
      "Use a different title for each question.",
      400,
    );
    labels.add(label);
    if (hasOptions(q.kind)) {
      check(
        q.options.length >= 2 &&
          new Set(q.options.map((x) => x.toLowerCase())).size === q.options.length,
        "Enter 2–30 different choices for " + q.label,
        400,
      );
    } else q.options = [];
  }
  check(
    items.filter((q) => q.kind === "PowerPoint").length <= 1,
    "Add only one presentation field.",
    400,
  );
  return items.length ? JSON.stringify(items) : "";
}

export const formVersion = (d: Data) => sign("event-form:" + (d.registrationForm || ""));

// Check the file container without opening a document or extracting any entries.
// Attachments remain untrusted, even when the container matches.
function hasPresentationParts(bytes: Buffer) {
  const entries = new Set<string>();
  let total = 0;
  try {
    unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        total += originalSize;
        if (
          total > 100_000_000 ||
          entries.size >= 3000 ||
          entries.has(name) ||
          /(^|[\\/])\.\.([\\/]|$)|vbaProject|activeX|\.exe$/i.test(name)
        )
          throw Error();
        entries.add(name);
        return false;
      },
    });
    return (
      entries.has("[Content_Types].xml") &&
      entries.has("ppt/presentation.xml") &&
      entries.has("ppt/slides/slide1.xml")
    );
  } catch {
    return false;
  }
}
export async function presentation(file: File) {
  check(file.size > 0 && file.size <= 4_000_000, "Choose a PowerPoint file up to 4 MB.", 400);
  const bytes = Buffer.from(await file.arrayBuffer());
  const ext = file.name.split(".").pop()?.toLowerCase();
  const legacy =
    ext === "ppt" &&
    bytes.subarray(0, 8).equals(Buffer.from("d0cf11e0a1b11ae1", "hex")) &&
    bytes.includes(Buffer.from("PowerPoint Document", "utf16le"));
  const modern =
    ext === "pptx" &&
    bytes.subarray(0, 4).equals(Buffer.from("504b0304", "hex")) &&
    hasPresentationParts(bytes);
  check(
    (modern || legacy) &&
      !bytes.includes("vbaProject.bin") &&
      !bytes.includes(Buffer.from("_VBA_PROJECT", "utf16le")),
    "Choose a .ppt or .pptx presentation without macros.",
    400,
  );
  return { bytes, ext: modern ? "pptx" : "ppt" };
}

export async function responseFor(d: Data, form: FormData, member = false) {
  if (d.registrationForm || form.has("registrationVersion"))
    check(
      form.get("registrationVersion") === formVersion(d),
      "Registration questions changed. Reload the event.",
      409,
    );
  const answers: Data = Object.create(null);
  let deck: Awaited<ReturnType<typeof presentation>> | undefined;
  for (const [i, q] of questions(d.registrationForm).entries()) {
    if (member && q.captain) continue;
    const entries = form.getAll("answer" + i);
    const error = "Check your answer for “" + q.label + "”.";
    check(q.kind === "Checkboxes" || entries.length <= 1, error, 400);
    if (q.kind === "PowerPoint") {
      const file = entries[0];
      if (file instanceof File && file.size) {
        deck = await presentation(file);
        answers[q.label] = "Presentation attached (." + deck.ext + ")";
      } else check(!q.required, error, 400);
      continue;
    }
    const values = entries.map((v) => (typeof v === "string" ? v.trim() : ""));
    const value = values[0] || "";
    if (!value && !q.required && values.length <= 1) continue;
    check(
      value &&
        !value.includes("\0") &&
        value.length <= (q.kind === "Paragraph" ? 2500 : q.kind === "URL" ? 1000 : 250),
      error,
      400,
    );
    if (hasOptions(q.kind))
      check(
        new Set(values).size === values.length && values.every((v) => q.options.includes(v)),
        error,
        400,
      );
    if (q.kind === "Phone")
      check(
        /^\+?[\d ()-]{7,24}$/.test(value) && /^\d{7,15}$/.test(value.replace(/\D/g, "")),
        error,
        400,
      );
    if (q.kind === "Email") check(z.email().safeParse(value).success, error, 400);
    if (q.kind === "URL") check(z.url({ protocol: /^https$/ }).safeParse(value).success, error, 400);
    if (q.kind === "Number") check(/^-?\d+(\.\d+)?$/.test(value), error, 400);
    if (q.kind === "Date") check(z.iso.date().safeParse(value).success, error, 400);
    answers[q.label] = values.join(" · ");
  }
  const data: Data = {};
  if (Object.keys(answers).length) data.answers = JSON.stringify(answers);
  if (deck) data.presentation = deck.ext;
  return { data, deck };
}
export async function savePresentation(
  record: string,
  deck: Awaited<ReturnType<typeof presentation>> | undefined,
) {
  if (deck)
    await one(sql`insert into registration_decks(record_id,content)
    values(${record},decode(${deck.bytes.toString("base64")},'base64')) returning record_id`);
}
