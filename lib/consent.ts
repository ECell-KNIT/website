import { createHash } from "node:crypto";
import { check, limit } from "./core";

export const privacyRequests = [
  "Withdraw consent",
  "Access my data",
  "Correct my data",
  "Erase my data",
  "Raise a grievance",
] as const;
const purposes: Record<string, string> = {
  magic: "use my email for sign-in codes and account access",
  profile: "store my name and student details to manage my E-Cell account",
  speaker: "review my E-Talks proposal and contact me about the session",
  idea: "review my idea and use any email I provide to follow up",
  subscribe: "send me newsletter emails after I confirm my subscription",
  register: "use my student details, answers and any uploaded slides for registration, attendance and certificate verification",
  squad:
    "use my student details, answers and any uploaded slides for team registration, attendance and certificates, and show my name to teammates",
  request: "use my contact details, topic and preferred time to arrange mentoring",
  apply: "share my student details and answers with authorised recruitment reviewers",
  pitch: "share my startup submission with authorised council reviewers",
  listing:
    "use my profile for the co-founder directory and show it to signed-in students when published",
};
export function purposeFor(op: string) {
  const [action, key, mode, decision] = op.split(":");
  if (action === "squad" && mode === "leave") return;
  if (action === "pitch" && key && decision === "withdraw") return;
  return Object.hasOwn(purposes, action) ? purposes[action] : undefined;
}

export function noticeVersion(op: string, notice: string) {
  return createHash("sha256")
    .update(JSON.stringify([op.split(":")[0], purposeFor(op), notice, limit("RETENTION_DAYS", 180)]))
    .digest("hex");
}

export function checkConsent(op: string, form: FormData, notice: string) {
  const values = form.getAll("_consent");
  check(values.length === 1, "Review the privacy notice and select the consent checkbox.", 400);
  const version = noticeVersion(op, notice);
  check(values[0] === version, "The privacy notice or purpose has changed. Reload and review it.", 409);
  return version;
}
