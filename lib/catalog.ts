import { z } from "zod";
import { check, text, datetime, email, id, sign, local, moment, siteSections } from "./core";
import { one, rows, sql, type Item, type Data } from "./db";
export const defaults: Record<string, Data> = {
  homepage: {
    intro:
      "A student-led community for aspiring founders at Kamla Nehru Institute of Technology, Sultanpur.",
    about:
      "We bring students across branches together to explore entrepreneurship. That can start with a problem you’ve noticed on campus, a conversation with a founder or a first pitch to your peers.",
  },
  academic: { branches: "CSE, IT, ECE, EE, ME, CE" },
  contact: {},
  impact: {},
  privacy: {
    notice: `We use the information you submit to run E-Cell KNIT activities.

For team events, teammates can see each other’s names. Each student joins using their own account. A complete team receives individual tickets.

We use your email to verify your account and your name, roll number, branch and year to manage applications, event registrations, attendance and certificates. Council reviewers see your preferred post and answers. Authorised staff can download confidential applications and attendance. Certificate verification shows your name and event to anyone with the code.

Startup submissions and deck links are private to the submitting account and authorised reviewers. Referral requires separate permission. Closed submissions follow the retention period for applications.

You can send an event idea anonymously. Keep your tracking code private. It shows the status and any public note. A signed-in submission also appears in your dashboard. We use your session requests to arrange mentoring.

A co-founder profile is optional and visible to signed-in students. An accepted connection shares both email addresses. You may hide or delete your listing and block or report another member. The council investigates reports.

We send account codes and activity updates by email. Our mail provider processes delivery details. Newsletter emails require separate confirmation. Use the unsubscribe link in any issue to stop delivery.

We aim to delete applications and ideas after 180 days. Applications in an open round are kept until it closes. Account and attendance information is kept for ongoing access and certificate verification. Restricted backups and authorised exports may retain copies until their scheduled removal.

We may need to verify your identity before acting on a privacy request.`,
  },
};

// Overlay council settings on defaults without changing untouched sections.
export async function settings() {
  const result = { ...defaults };
  for (const record of await rows(
    sql`select * from records where kind in ('homepage','contact','academic','impact','privacy')`,
  ))
    result[record.kind] = record.d;
  return result;
}
export const branches = (site: Record<string, Data>) =>
  site.academic.branches.split(",").map((value) => value.trim());
export const years = ["1", "2", "3", "4"];
export const ordered = ["people", "faqs", "startups", "categories", "resources", "sponsors"];
export const photos = ["people", "events", "mentors", "posts", "sponsors", "startups"];
export const inbox = ["pitches", "applications", "ideas", "attendance", "reports", "requests"];
export const totals: Data = {
  events: "Events held",
  participants: "Participants",
  startups: "Startups",
  mentors: "Mentors",
};
export type Spec = [string, string, (string[] | string)?, number?, string?, string?];
const publication: Spec = ["published", "Publish with permission", "checkbox"];
const name: Spec = ["name", "Name", "text", 120];
const title: Spec = ["title", "Title", "text", 140];
const slug: Spec = ["slug", "Page address", "slug", 100, "Use lowercase letters, numbers and hyphens."];
const description: Spec = ["description", "Description", "area", 8000];
const linkedin: Spec = ["linkedin", "LinkedIn profile", "url?"];
const site: Spec = ["link", "Website", "url?"];
const bio: Spec = ["bio", "Short bio", "area?", 1200];
const date = (key: string, label: string, optional = false): Spec => [
  key,
  label + " (IST)",
  optional ? "datetime-local?" : "datetime-local",
];
export const catalog: Record<string, Spec[]> = {
  homepage: [
    ["intro", "Introduction", "area", 500, "Appears beside the light bulb."],
    ["about", "About us", "area", 3000],
  ],
  academic: [
    [
      "branches",
      "Available branches",
      "text",
      800,
      "Separate branch names with commas. Used on profile and council forms.",
    ],
  ],
  contact: [
    ["email", "Council email", "email", 254, "Receives private alerts and appears in the footer."],
    ["instagram", "Instagram", "url?"],
    linkedin,
    ["youtube", "YouTube", "url?"],
  ],
  impact: Object.entries(totals).map(([field, label]) => [
    field,
    label,
    "integer?",
    9,
    "Leave blank for an automatic count.",
  ]),
  privacy: [
    [
      "notice",
      "How we use personal information",
      "area",
      12000,
      "Include retention, consent and how to request deletion.",
    ],
  ],
  people: [
    ["group", "Group", ["Professor in charge", "Team", "Alumni"]],
    name,
    ["post", "Designation", "text", 110],
    ["department", "Department", "text?", 100, "", "Professor in charge|Team"],
    ["branch", "Branch", "branch", 100, "", "Team"],
    ["year", "Current year", years, 1, "", "Team"],
    ["graduation", "Graduation year", "year", 4, "", "Alumni"],
    ["company", "Current company and role", "text", 180, "", "Alumni"],
    bio,
    linkedin,
    publication,
  ],
  events: [
    title,
    slug,
    date("starts", "Start"),
    date("ends", "End"),
    ["venue", "Venue"],
    ["etalk", "Include in E-Talks", "checkbox"],
    ["speaker", "E-Talks speaker", "text?", 120, "Required for a published E-Talk. Publish only with permission."],
    ["speakerRole", "Designation and organisation", "text?", 180],
    ["speakerBio", "Speaker bio", "area?", 600],
    ["recording", "YouTube recording", "url?", 2048, "Shown only after the E-Talk ends, alongside any gallery."],
    description,
    ["mode", "Registration", ["None", "Internal", "External"]],
    [
      "registerUntil",
      "Registration deadline (IST)",
      "datetime-local?",
      30,
      "If blank, individual entry closes at event end and team entry at event start.",
      "Internal|External",
    ],
    [
      "capacity",
      "Capacity (students)",
      "positive",
      6,
      "Individual events have a waitlist. Team events admit complete teams only.",
      "Internal",
    ],
    [
      "teamSize",
      "Students per team",
      "text?",
      2,
      "Leave blank for individual registration. For teams, enter 2–12 and set capacity in multiples of this number.",
      "Internal",
    ],
    ["link", "Registration link", "url", 2048, "", "External"],
    [
      "recap",
      "Event recap",
      "url?",
      2048,
      "Shown after the event only if there are no visible gallery photos.",
    ],
    publication,
  ],
  announcements: [
    ["text", "Announcement", "text", 240],
    ["link", "Details link", "url?"],
    ["state", "Publication", ["Draft", "Live"]],
    date("starts", "Show from", true),
    date("ends", "Hide from", true),
  ],
  faqs: [["question", "Question", "text", 240], ["answer", "Answer", "area", 4000], publication],
  rounds: [
    ["title", "Round title", "text", 120],
    ["notice", "Notice", "area", 5000],
    date("starts", "Open"),
    date("ends", "Deadline"),
    ["results", "Public results", "area?", 5000, "Exclude personal contact information."],
    ["link", "Results link", "url?"],
  ],
  applications: [
    ["status", "Application status", ["New", "Under review", "Shortlisted", "Rejected"]],
    ["note", "Internal note", "area?", 3000],
  ],
  pitches: [
    [
      "status",
      "Review stage",
      ["Submitted", "Under review", "Changes requested", "Shortlisted", "Referred to IISF", "Declined"],
    ],
    ["note", "Feedback for the student", "area?", 2000],
    ["internal", "Council only", "area?", 2000],
  ],
  ideas: [
    ["status", "Idea status", ["Received", "Under review", "Shortlisted", "Scheduled", "Declined"]],
    ["event", "Scheduled event", "events", 100, "", "Scheduled"],
    ["note", "Public note", "area?", 2000, "Visible to the submitter."],
  ],
  startups: [
    name,
    slug,
    ["tagline", "Tagline"],
    description,
    ["founders", "Founder names", "text?", 500, "For founders without a council profile."],
    ["people", "Linked founders", "people?"],
    ["sector", "Sector"],
    ["stage", "Stage"],
    ["founded", "Founded year", "year"],
    site,
    publication,
  ],
  mentors: [
    name,
    ["expertise", "Expertise tags", "text", 500, "Separate with commas."],
    ["bio", "Biography", "area", 3000],
    linkedin,
    publication,
  ],
  requests: [
    ["status", "Session decision", ["Accepted", "Declined", "Rescheduled"]],
    date("slot", "Session time"),
  ],
  categories: [name, publication],
  resources: [
    title,
    ["category", "Category", "categories"],
    ["type", "Resource type", ["Template", "Pitch-deck guide", "Funding scheme", "Other"]],
    ["link", "Resource link", "url?"],
    ["deadline", "Deadline (IST)", "datetime-local?", 30, "", "Funding scheme"],
    publication,
  ],
  posts: [
    title,
    slug,
    ["author", "Author"],
    ["tags", "Tags", "text", 500, "Separate with commas."],
    ["body", "Story in Markdown", "area", 50000, "Headings, lists, links and emphasis are supported."],
    date("starts", "Publish on"),
    publication,
  ],
  sponsors: [name, ["level", "Partnership type"], site, publication],
  reports: [
    ["status", "Moderation decision", ["Open", "Dismissed", "Suspend listing", "Reinstate listing"]],
    ["note", "Internal note", "area?", 2000],
  ],
};
export const choice = z.object({
  prompt: text(180),
  type: z.enum(["Short text", "Long text", "Single choice"]),
  required: z.boolean(),
  max: z.coerce.number().int().min(1).max(1500),
  choices: z.array(text(180)).max(30),
});
export type Question = z.infer<typeof choice>;
export const questions = (data: Data): Question[] => JSON.parse(data.questions || "[]");
export const rolesOf = (data: Data): string[] => JSON.parse(data.roles || "[]");
export function unique(values: string[]) {
  check(
    new Set(values.map((entry) => entry.trim().toLowerCase())).size === values.length,
    "Remove duplicate entries.",
    400,
  );
}

// Reassemble parallel HTML inputs into versioned recruitment questions.
export function repeat(form: FormData) {
  const roles = z.array(text(180)).min(1).max(50).parse(form.getAll("roleName"));
  const prompts = form.getAll("prompt");
  check(prompts.length <= 10, "Use at most ten questions.", 400);
  unique(roles);
  const questionList = prompts.map((prompt, index) => {
    const fieldValue = (field: string) => form.getAll(field)[index];
    const options = String(fieldValue("choices") || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    const question = choice.parse({
      prompt,
      type: fieldValue("answerType"),
      required: fieldValue("need") === "Required",
      max: fieldValue("max"),
      choices: fieldValue("answerType") === "Single choice" ? options : [],
    });
    if (question.type === "Single choice") {
      check(
        options.length >= 2 && options.every((option) => option.length <= question.max),
        "Enter at least two choices within the answer limit.",
        400,
      );
      unique(options);
    }
    return question;
  });
  unique(questionList.map((question) => question.prompt));
  return { roles: JSON.stringify(roles), questions: JSON.stringify(questionList) };
}

// Bind applications to the exact prompts and roles presented.
export const version = (round: Item) =>
  sign(JSON.stringify([round.id, round.d.roles, round.d.questions]));

// Resolve time-based labels from stored intent using half-open IST windows.
export function state(item: Item, now = local()) {
  const data = item.d;
  if (item.kind === "resources" && data.pendingPdf) return "Awaiting PDF scan";
  if (item.kind === "resources" && data.rejectedPdf) return "PDF rejected";
  if (item.kind === "rounds") {
    if (data.state !== "Active") return data.state;
    return now < data.starts ? "Scheduled" : now >= data.ends ? "Closed" : "Open";
  }
  if (item.kind === "announcements")
    return data.state === "Draft"
      ? "Draft"
      : data.starts > now
        ? "Scheduled"
        : data.ends && data.ends <= now
          ? "Expired"
          : "Live";
  if (item.kind === "posts" && data.published === "yes" && data.starts > now) return "Scheduled";
  if (item.kind === "events" && data.published === "yes")
    return data.starts >= now ? "Upcoming" : data.ends <= now ? "Past" : "In progress";
  return data.status || (data.published === "yes" ? "Published" : "Draft");
}

// Scheduled stories remain private until their start time.
export function registrationOpen(d: Data, now = local()) {
  return (
    d.published === "yes" &&
    d.mode === "Internal" &&
    d.starts > now &&
    d.ends > now &&
    (!d.registerUntil || d.registerUntil > now)
  );
}

export function checkInOpen(d: Data, now = Date.now()) {
  const margin = 7200000;
  return (
    d.published === "yes" &&
    d.mode === "Internal" &&
    now >= +moment(d.starts) - margin &&
    now < +moment(d.ends) + margin
  );
}

export function visible(item: Item, now = local()) {
  return item.d.published === "yes" && (item.kind !== "posts" || item.d.starts <= now);
}

// Accept only the fields applicable to the selected editor mode.
export function validate(kind: string, fields: Data, options: string[]) {
  const data: Data = {};
  for (const [key, label, spec = "text", max, , condition] of catalog[kind]) {
    if (condition && !condition.split("|").includes(fields[controller(kind)])) continue;
    const type = typeof spec === "string" ? spec.replace("?", "") : "select";
    const value = fields[key] || "";
    if (type === "checkbox") {
      data[key] = z.enum(["", "yes"]).parse(value);
      continue;
    }
    if (!value && typeof spec === "string" && spec.endsWith("?")) {
      data[key] = "";
      continue;
    }
    try {
      const parsed = text(max ?? (type === "url" ? 2048 : 180)).parse(value);
      if (Array.isArray(spec)) z.enum(spec).parse(parsed);
      else if (type === "branch") z.enum(options).parse(parsed);
      else if (type === "year")
        z.coerce
          .number()
          .int()
          .min(1900)
          .max(Number(local().slice(0, 4)))
          .parse(parsed);
      else if (type === "url") z.url({ protocol: /^https?$/ }).parse(parsed);
      else if (type === "slug")
        z.string()
          .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
          .parse(parsed);
      else if (type === "datetime-local") datetime.parse(parsed);
      else if (type === "integer" || type === "positive")
        z.string()
          .regex(type === "positive" ? /^[1-9]\d*$/ : /^\d+$/)
          .parse(parsed);
      else if (type === "email") email.parse(parsed);
      else if (type === "events" || type === "categories") id.parse(parsed);
      data[key] = parsed;
    } catch {
      check(false, "Check the field “" + label + "”.", 400);
    }
  }
  if (data.starts && data.ends) check(data.starts < data.ends, "Choose an end after the start.", 400);
  if (kind === "events" && data.etalk) {
    check(!data.published || data.speaker, "Enter the speaker’s name before publishing an E-Talk.", 400);
    if (data.recording) {
      const url = new URL(data.recording);
      const video = url.hostname === "youtu.be" ? url.pathname.slice(1)
        : ["www.youtube.com", "youtube.com", "m.youtube.com"].includes(url.hostname)
          ? url.pathname === "/watch" ? url.searchParams.get("v")
            : url.pathname.match(/^\/(?:live|shorts|embed)\/([^/]+)$/)?.[1]
          : "";
      check(url.protocol === "https:" && /^[a-zA-Z0-9_-]{11}$/.test(video || ""),
        "Enter a YouTube video link.", 400);
      data.recording = "https://www.youtube.com/watch?v=" + video;
    }
  }
  if (kind === "events" && data.teamSize) {
    check(
      /^(?:[2-9]|1[0-2])$/.test(data.teamSize) && Number(data.capacity) % Number(data.teamSize) === 0,
      "Use 2–12 students per team and a capacity divisible by team size.",
      400,
    );
    if (!data.registerUntil) data.registerUntil = data.starts;
  }
  if (kind === "events" && data.registerUntil) {
    check(data.registerUntil <= data.starts, "Registration must close by the event start.", 400);
  }
  if (kind === "academic") {
    const branchNames = z.array(text(80)).min(1).max(60).parse(data.branches.split(","));
    unique(branchNames);
    data.branches = branchNames.join(", ");
  }
  return data;
}

// Select the field that controls conditional inputs in each editor.
export const controller = (kind: string) =>
  ({ events: "mode", resources: "type", people: "group" })[kind] || "status";
export const labelOf = (item: Item) =>
  (item.kind === "pitches" && item.d.title) ||
  item.d.name ||
  item.d.title ||
  item.d.question ||
  item.d.text ||
  item.d.topic ||
  item.d.reason ||
  item.kind;

// Active rounds may touch at a boundary but must never overlap.
export async function overlap(data: Data, except: string | null) {
  check(
    !(await one(
      sql`select id from records where kind='rounds' and id is distinct from ${except}::uuid and d->>'state'<>'Draft' and d->>'starts'<${data.ends} and d->>'ends'>${data.starts}`,
    )),
    "Another recruitment round overlaps these dates.",
    400,
  );
}
export function isSetting(kind: string) {
  return Object.hasOwn(siteSections, kind);
}
