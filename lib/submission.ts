import { currentStudent, alumniMessage } from "./identity";
import { z } from "zod";
import { check, text, email, sign, token, id, origin } from "./core";
import { add, get, lock, update, type Data, type Student } from "./db";
import { settings, rolesOf, questions, state, version } from "./catalog";
import { attempt } from "./auth";
import { mail } from "./mail";

// Freeze identity at submission time so subsequent corrections preserve history.
export function snapshot(applicant: Student) {
  const student = currentStudent(applicant);
  check(student?.name && student.roll, "Complete your profile first.", 400);
  check(!student.alumni, alumniMessage);
  return {
    name: student.name,
    email: student.email,
    roll: student.roll,
    branch: student.branch,
    year: String(student.year),
    ...(student.program ? { program: student.program } : {}),
  };
}

// Store the tracking digest and return the private code only to the submitter.
export async function submitIdea(fields: Data, applicant?: Student, speaker = false) {
  const code = token();
  const to = speaker || fields.email ? email.parse(fields.email) : "";
  await add(
    "ideas",
    {
      ...(speaker ? {
        speaker: text(120).parse(fields.speaker),
        organisation: text(180, 0).parse(fields.organisation || ""),
      } : {}),
      title: speaker ? "E-Talks · " + text(100).parse(fields.title) : text(110).parse(fields.title),
      concept: text(2500).parse(fields.concept),
      email: to,
      status: "Received",
      tracking: sign("idea:" + code),
    },
    applicant?.id,
  );
  await mail(
    (await settings()).contact.email,
    speaker ? "New E-Talks speaker proposal" : "New event idea",
    "A new event idea is ready for review. Sign in to the council admin to read it.",
  );
  if (to && (await attempt("idea-confirm:" + to, 3, 900)))
    await mail(
      to,
      speaker ? "E-Talks proposal received" : "Idea received",
      "Keep this tracking code private: " + code + "\n" + origin() + "/ideas/track",
    );
  return code;
}

// Verify the round version before interpreting answers by question index.
export async function apply(parts: string[], fields: Data, applicant: Student) {
  check(!applicant.alumni, alumniMessage);
  check(applicant.roll);
  await lock("rounds");
  const round = await get("rounds", id.parse(parts[1]), true);
  check(
    round && state(round) === "Open" && version(round) === fields.version,
    "Applications closed or the form changed. Reload before applying.",
    409,
  );
  const answers: Data = Object.create(null);
  for (const [index, question] of questions(round.d).entries()) {
    const value = text(question.max, question.required ? 1 : 0).parse(fields["q" + index] || "");
    check(
      !value || question.type !== "Single choice" || question.choices.includes(value),
      "Select an available choice.",
      400,
    );
    answers[question.prompt] = value;
  }
  const data = {
    ...snapshot(applicant),
    role: z.enum(rolesOf(round.d)).parse(fields.role),
    title: round.d.title,
    answers: JSON.stringify(answers),
    status: "New",
  };
  if (parts[2] === "new") await add("applications", data, applicant.id, round.id);
  else {
    const item = await get("applications", id.parse(parts[2]), true);
    check(
      item &&
        item.owner === applicant.id &&
        item.parent === round.id &&
        item.d.status !== "Withdrawn" &&
        String(item.revision) === parts[3],
    );
    await update(item, { ...item.d, ...data });
  }
  check(state(round) === "Open", "The deadline has passed.", 409);
  await mail(
    (await settings()).contact.email,
    "Council application",
    "A council application is ready for review. Sign in to the council admin to read it.",
  );
  if (process.env.CONFIRM_APPLICANT !== "0")
    await mail(
      applicant.email,
      "Application received",
      "We received your council application. Check the recruitment page for results.",
    );
}
