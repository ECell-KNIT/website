import type { Student } from "./db";

// Council-maintained roll codes. Duration counts sessions attended, not the final year label.
export const academics = {
  branches: {
    "1": "Civil",
    "2": "CSE",
    "3": "Electrical",
    "4": "Electronics",
    "5": "Mechanical",
    "6": "IT",
    "7": "MCA",
  },
  programs: {
    "B.Tech": { firstYear: 1, duration: 4 },
    "B.Tech (Lateral Entry)": { firstYear: 2, duration: 3 },
    MCA: { firstYear: 1, duration: 2 },
  },
} as const;
export const defaultPattern = "[0-9]{2}[1-7][0-9]{2}|[0-9]{2}8[1-6][0-9]{2}";
export const rollPattern = (pattern = process.env.ROLL_NUMBER_PATTERN || defaultPattern) =>
  new RegExp("^(?:" + pattern + ")$");
export function sessionMonth() {
  const month = Number(process.env.ACADEMIC_YEAR_START_MONTH || 8);
  if (!Number.isInteger(month) || month < 1 || month > 12) throw Error("Invalid academic start month");
  return month;
}

// A custom pattern may narrow admissions but cannot create a new KNIT roll series.
export function parseRoll(roll: string, pattern = rollPattern()) {
  if (typeof roll !== "string" || !rollPattern(defaultPattern).test(roll) || !pattern.test(roll))
    return null;
  const lateral = roll.length === 6;
  const digit = roll[lateral ? 3 : 2] as keyof typeof academics.branches;
  const program: keyof typeof academics.programs = lateral
    ? "B.Tech (Lateral Entry)"
    : digit === "7"
      ? "MCA"
      : "B.Tech";
  return {
    program,
    batchYear: 2000 + Number(roll.slice(0, 2)),
    branch: academics.branches[digit],
    serial: Number(roll.slice(-2)),
  };
}

// The name prefix can contain more than one word. It never proves a person's name.
export function parseKnitEmail(email: string) {
  const [local, domain, ...extra] = email.toLowerCase().split("@");
  const separator = local.lastIndexOf(".");
  if (extra.length || domain !== "knit.ac.in" || separator < 1 || /\s/.test(local)) return null;
  const roll = local.slice(separator + 1);
  return parseRoll(roll) ? roll : null;
}

// Use an IST calendar, independent of the host time zone. An offset records a repeat year.
export function currentStudyYear(
  parsed: NonNullable<ReturnType<typeof parseRoll>>,
  now: Date | number = Date.now(),
  startMonth = sessionMonth(),
  offset = 0,
) {
  const india = new Date(+now + 330 * 60000);
  const start = india.getUTCFullYear() - Number(india.getUTCMonth() + 1 < startMonth);
  const elapsed = start - parsed.batchYear + offset;
  if (!Number.isFinite(elapsed) || elapsed < 0 || start < parsed.batchYear) return null;
  const course = academics.programs[parsed.program];
  return elapsed >= course.duration ? "Graduated" : course.firstYear + elapsed;
}
export const alumniMessage =
  "Alumni can view their records and certificates. This action is for current students only.";
export const isKnit = (address: string) => address.toLowerCase().endsWith("@knit.ac.in");

// Only explicitly empty configuration enables the manual profile flow.
export function eligible(address: string, now: Date | number = Date.now()) {
  const domains = (process.env.ALLOWED_DOMAINS ?? "knit.ac.in").trim().toLowerCase();
  if (!isKnit(address)) return !domains;
  const roll = parseKnitEmail(address);
  return (
    (!domains || domains.split(",").some((domain) => domain.trim() === "knit.ac.in")) &&
    !!roll &&
    currentStudyYear(parseRoll(roll)!, now) !== null
  );
}

// Recompute even during an existing session. Unverified legacy rows must sign in again.
export function currentStudent(student: Student, now: Date | number = Date.now()): Student | undefined {
  if (!eligible(student.email, now)) return;
  if (!isKnit(student.email)) return student;
  const roll = parseKnitEmail(student.email);
  if (!roll || student.roll !== roll || !student.program) return;
  const parsed = parseRoll(roll)!;
  const year = currentStudyYear(parsed, now, sessionMonth(), student.year_offset);
  if (year === null) return;
  return {
    ...student,
    branch: parsed.branch,
    program: parsed.program,
    year: year === "Graduated" ? null : year,
    alumni: year === "Graduated",
  };
}
