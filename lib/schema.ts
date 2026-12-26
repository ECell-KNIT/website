import { certificateLayoutSchema } from "./certificate-layout";
import { questionsSchema } from "./registration-fields";
import { z } from "zod";
import { datetime } from "./core";
import { eventReportSchema } from "./event-report";

// Stored records remain string-valued for compatibility with existing forms and exports.
// Validate nested JSON without transforming snapshots or putting their contents in errors.
const string = z.string();
const required = string.min(1);
const optional = string.optional();
const published = z.enum(["yes", ""]).optional();
const date = datetime;
const optionalDate = date.or(z.literal("")).optional();
const url = z.url({ protocol: /^https?$/ });
const link = url.or(z.literal("")).optional();
const slug = string.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const media = string.regex(/^[0-9a-f]{32}\.webp$/);
const photos = { photo: media.optional(), thumb: media.optional() };
const email = z.email().max(254);
const year = z.enum(["1", "2", "3", "4"]);
const flag = z.enum(["yes", ""]);
const count = string.regex(/^\d*$/).optional();
const snapshot = {
  name: required,
  email,
  roll: required,
  branch: required,
  year,
  program: z.enum(["B.Tech", "B.Tech (Lateral Entry)", "MCA"]).optional(),
  title: required,
};
const question = z.strictObject({
  prompt: required,
  type: z.enum(["Short text", "Long text", "Single choice"]),
  required: z.boolean(),
  max: z.number().int().min(1).max(1500),
  choices: z.array(required).max(30),
});
function encoded(schema: z.ZodType) {
  return string.refine((value) => {
    try {
      return schema.safeParse(JSON.parse(value)).success;
    } catch {
      return false;
    }
  });
}
export const schemas: Record<string, z.ZodType> = {
  homepage: z.strictObject({ intro: required, about: required }),
  contact: z.strictObject({
    email: email.or(z.literal("")).optional(),
    instagram: link,
    linkedin: link,
    youtube: link,
  }),
  academic: z.strictObject({ branches: required }),
  privacy: z.strictObject({ notice: required }),
  impact: z.strictObject({ events: count, participants: count, startups: count, mentors: count }),
  people: z
    .strictObject({
      group: z.enum(["Professor in charge", "Team", "Alumni"]),
      name: required,
      post: required,
      department: optional,
      branch: optional,
      year: year.optional(),
      graduation: optional,
      company: optional,
      bio: optional,
      linkedin: link,
      published,
      ...photos,
    })
    .refine((person) => person.group !== "Team" || !!(person.branch && person.year))
    .refine((person) => person.group !== "Alumni" || !!(person.graduation && person.company)),
  events: z
    .strictObject({
      title: required,
      slug,
      starts: date,
      ends: date,
      registrationForm: encoded(questionsSchema).optional(),
      certificateTemplate: media.optional(),
      certificateLayout: encoded(certificateLayoutSchema).optional(),
      teamSize: string.regex(/^(?:[2-9]|1[0-2])?$/).optional(),
      registerUntil: optionalDate,
      venue: required,
      etalk: flag.optional(),
      speaker: optional,
      speakerRole: optional,
      speakerBio: optional,
      recording: link,
      description: required,
      mode: z.enum(["None", "Internal", "External"]),
      capacity: string.regex(/^[1-9]\d*$/).optional(),
      link,
      recap: link,
      report: encoded(eventReportSchema).optional(),
      published,
      ...photos,
    })
    .refine((event) => event.mode !== "Internal" || !!event.capacity, { path: ["capacity"] })
    .refine((event) => event.mode !== "External" || !!event.link, { path: ["link"] }),
  gallery: z.strictObject({ photo: media, thumb: media, caption: optional, published }),
  announcements: z.strictObject({
    text: required,
    link,
    state: z.enum(["Draft", "Live"]),
    starts: optionalDate,
    ends: optionalDate,
  }),
  faqs: z.strictObject({ question: required, answer: required, published }),
  rounds: z.strictObject({
    title: required,
    notice: required,
    state: z.enum(["Draft", "Active", "Results released"]),
    starts: date,
    ends: date,
    roles: encoded(z.array(required).min(1).max(50)),
    questions: encoded(z.array(question).max(10)),
    results: optional,
    link,
  }),
  applications: z.strictObject({
    ...snapshot,
    role: required,
    answers: encoded(z.record(string, string)),
    status: z.enum(["New", "Under review", "Shortlisted", "Rejected", "Withdrawn"]),
    note: optional,
  }),
  rosters: z.strictObject({
      answers: encoded(z.record(string, string)).optional(),
      presentation: z.enum(["ppt","pptx"]).optional(),
    team: required,
    code: required,
    role: z.enum(["Captain", "Member"]),
    name: required,
  }),
  attendance: z
    .strictObject({
      answers: encoded(z.record(string, string)).optional(),
      presentation: z.enum(["ppt","pptx"]).optional(),
      ...snapshot,
      team: optional,
      role: optional,
      ticket: required,
      status: z.enum(["Confirmed", "Waitlisted", "Attended"]),
      checked: date.optional(),
      certificate: string.regex(/^[a-f0-9]{32}$/).optional(),
    })
    .refine((record) =>
      record.status === "Attended" ? !!record.checked : !record.checked && !record.certificate,
    ),
  pitches: z.strictObject({
    ...snapshot,
    problem: required,
    solution: required,
    audience: required,
    team: required,
    stage: z.enum(["Idea", "Prototype", "Pilot", "Revenue"]),
    support: required,
    deck: z.url({ protocol: /^https$/ }).or(z.literal("")),
    referral: flag,
    status: z.enum([
      "Submitted",
      "Under review",
      "Changes requested",
      "Shortlisted",
      "Referred to IISF",
      "Declined",
      "Withdrawn",
    ]),
    note: optional,
    internal: optional,
  }),
  ideas: z.strictObject({
    speaker: optional,
    organisation: optional,
    title: required,
    concept: required,
    email: email.or(z.literal("")),
    tracking: required,
    status: z.enum(["Received", "Under review", "Shortlisted", "Scheduled", "Declined"]),
    note: optional,
  }),
  startups: z.strictObject({
    name: required,
    slug,
    tagline: required,
    description: required,
    founders: optional,
    people: string,
    sector: required,
    stage: required,
    founded: required,
    link,
    published,
    ...photos,
  }),
  mentors: z.strictObject({
    name: required,
    expertise: required,
    bio: required,
    linkedin: link,
    published,
    ...photos,
  }),
  requests: z.strictObject({
    ...snapshot,
    topic: required,
    slot: date,
    status: z.enum(["Requested", "Accepted", "Declined", "Rescheduled"]),
  }),
  categories: z.strictObject({ name: required, published }),
  resources: z
    .strictObject({
      title: required,
      type: z.enum(["Template", "Pitch-deck guide", "Funding scheme", "Other"]),
      link,
      deadline: optionalDate,
      pdf: string.regex(/^[0-9a-f]{32}\.pdf$/).optional(),
      published,
    })
    .extend({
      pendingPdf: string.regex(/^[0-9a-f]{32}[.]pdf$/).optional(),
      rejectedPdf: z.literal("yes").optional(),
    })
    .refine((r) => r.pendingPdf || r.rejectedPdf
      ? !(r.pendingPdf && r.rejectedPdf) && !r.pdf && r.published !== "yes"
      : !!(r.pdf || r.link)),
  posts: z.strictObject({
    title: required,
    slug,
    body: required,
    author: required,
    tags: required,
    starts: date,
    sent: date.optional(),
    published,
    ...photos,
  }),
  sponsors: z.strictObject({ name: required, level: required, link, published, ...photos }),
  profiles: z.strictObject({
    skills: required,
    interests: required,
    looking: required,
    pitch: required,
    published: flag,
  }),
  connections: z.strictObject({ status: z.enum(["Pending", "Accepted", "Declined"]) }),
  reports: z.strictObject({
    name: required,
    details: required,
    reason: required,
    status: z.enum(["Open", "Dismissed", "Suspend listing", "Reinstate listing"]),
    note: optional,
  }),
  blocks: z.strictObject({}),
};
export function validateRecord(kind: string, data: unknown) {
  if (!Object.hasOwn(schemas, kind)) throw Error("Unknown record kind");
  const parsed = schemas[kind].safeParse(data);
  if (!parsed.success)
    throw Error("Invalid " + kind + " record at " + String(parsed.error.issues[0].path[0] || "root"));
}
