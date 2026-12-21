import { it, expect } from "vitest";
import { purposeFor, noticeVersion, checkConsent } from "../lib/consent";
it("binds consent to a single purpose and the current notice", () => {
  const form = new FormData();
  const version = noticeVersion("register:1", "Notice");
  expect(() => checkConsent("register:1", form, "Notice")).toThrow();
  form.append("_consent", version);
  expect(checkConsent("register:1", form, "Notice")).toBe(version);
  expect(() => checkConsent("apply:1", form, "Notice")).toThrow();
  expect(() => checkConsent("register:1", form, "Updated")).toThrow();
  form.append("_consent", version);
  expect(() => checkConsent("register:1", form, "Notice")).toThrow();
});
it("does not gate privacy requests or withdrawals on renewed consent", () => {
  for (const op of [
    "privacy",
    "remove",
    "unlist",
    "cancel:1",
    "withdraw:1",
    "pitch:1:2:withdraw",
    "squad:1:leave",
  ])
    expect(purposeFor(op)).toBeUndefined();
  for (const op of [
    "magic",
    "profile",
    "register:1",
    "apply:1",
    "pitch",
    "listing",
    "idea",
    "subscribe",
    "squad:1:create",
    "squad:1:join",
    "request:1",
  ])
    expect(purposeFor(op)).toBeTruthy();
});
