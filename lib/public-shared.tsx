import { alumniMessage } from "./identity";
import type { View } from "./ui";
import { sql, type Data } from "./db";
export const published = sql`d->>'published'='yes'`;
export const names: Data = {
  "/": "Entrepreneurship Cell",
  "/events": "Events",
  "/e-talks": "E-Talks",
  "/team": "Team",
  "/alumni": "Alumni",
  "/ideas": "Idea Notebook",
  "/recruitment": "Recruitment",
  "/privacy": "Privacy notice",
  "/startups": "Startups",
  "/mentors": "Mentors and speakers",
  "/resources": "Resources",
  "/blog": "Founder stories",
  "/sponsors": "Sponsors and partners",
};
export const blurbs: Data = {
  "/e-talks": "Explore founder conversations at KNIT Sultanpur, watch past sessions or propose a talk for students.",
  "/events":
    "Explore upcoming E-Cell KNIT events, find registration links and revisit past sessions in Sultanpur.",
  "/team": "Meet E-Cell KNIT’s professor in charge and the student council, with each member’s role.",
  "/alumni":
    "Meet former members of the Entrepreneurship Cell at KNIT Sultanpur and learn about their work.",
  "/ideas":
    "Suggest an entrepreneurship event for KNIT students through the council’s private Idea Notebook.",
  "/recruitment":
    "Read the latest E-Cell KNIT council recruitment notice, apply for open posts and check results.",
  "/privacy":
    "Learn how E-Cell KNIT handles submissions, how long records are kept and how to request deletion.",
};
export function studentPrompt(v: View) {
  if (!v.student)
    return (
      <p>
        <a className="textlink" href="/signin">
          Sign in
        </a>{" "}
        to continue with your student account.
      </p>
    );
  if (v.student.alumni) return <p>{alumniMessage}</p>;
  if (!v.student.roll || !v.student.name)
    return (
      <a className="textlink" href="/dashboard/profile">
        Complete your profile
      </a>
    );
  return null;
}
