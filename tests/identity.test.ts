import { it, expect } from "vitest";
import { parseKnitEmail, parseRoll, currentStudyYear, rollPattern } from "../lib/identity";
it("parses every regular and lateral branch, MCA and multi-part email prefixes", () => {
  for (const [index, branch] of [
    "Civil",
    "CSE",
    "Electrical",
    "Electronics",
    "Mechanical",
    "IT",
  ].entries()) {
    for (const prefix of ["25", "258"]) {
      const roll = prefix + (index + 1) + "04";
      expect(parseRoll(roll)).toEqual({
        program: prefix === "25" ? "B.Tech" : "B.Tech (Lateral Entry)",
        batchYear: 2025,
        branch,
        serial: 4,
      });
      expect(parseKnitEmail("MD.SOHIL." + roll + "@KNIT.AC.IN")).toBe(roll);
    }
  }
  expect(parseRoll("25774")).toEqual({ program: "MCA", batchYear: 2025, branch: "MCA", serial: 74 });
  expect(parseKnitEmail("md.sohil.25135@knit.ac.in")).toBe("25135");
  for (const value of [
    "25001",
    "25801",
    "258701",
    "259101",
    "2511",
    "241005",
    "2512x",
    "25204\n",
    "2581001",
  ]) {
    expect(parseRoll(value)).toBeNull();
    expect(rollPattern().test(value)).toBe(false);
  }
  for (const value of [
    "25204@knit.ac.in",
    ".25204@knit.ac.in",
    "a.258701@knit.ac.in",
    "a.25204@other.org",
    "a.25204@knit.ac.in.example",
    "a.25204.extra@knit.ac.in",
  ])
    expect(parseKnitEmail(value)).toBeNull();
});
it("computes KNIT years and alumni at IST session boundaries", () => {
  const at = (roll: string, date = "2026-12-01", month = 8) =>
    currentStudyYear(parseRoll(roll)!, new Date(date), month);
  expect(at("25204")).toBe(2);
  expect(at("258101")).toBe(3);
  expect(at("25701")).toBe(2);
  expect(at("25204", "2026-06-01")).toBe(1);
  expect(at("22204")).toBe("Graduated");
  expect(at("24701")).toBe("Graduated");
  expect(at("248101")).toBe(4);
  expect(at("238101")).toBe("Graduated");
  expect(at("27204")).toBeNull();
  expect(at("278101")).toBeNull();
  expect(at("25204", "2026-07-31T18:29:59.999Z")).toBe(1);
  expect(at("25204", "2026-07-31T18:30Z")).toBe(2);
  expect(at("25204", "2026-07-31T18:30Z", 9)).toBe(1);
});
