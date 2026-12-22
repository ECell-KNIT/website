import { expect, it } from "vitest";
import { driveFresh, notification, serviceFailures } from "../lib/monitor";

const rows = ["app", "db", "maintenance", "worker", "scanner", "proxy"].map((Service) => ({
  Service,
  State: "running",
  Health: Service === "proxy" ? "" : "healthy",
}));

it("accepts both Compose formats and flags stopped, missing and unhealthy services", () => {
  expect(serviceFailures(JSON.stringify(rows))).toEqual([]);
  const changed = rows.slice(1).map((row) => ({ ...row }));
  changed[1].Health = "unhealthy";
  changed[2].State = "exited";
  const lines = changed.map((row) => JSON.stringify(row)).join("\n");
  expect(serviceFailures(lines)).toEqual(["app", "worker", "maintenance"]);
  expect(() => serviceFailures("invalid")).toThrow();
});

it("alerts once per change and reports recovery", () => {
  expect(notification("", "")).toBe("");
  expect(notification("", "app")).toContain("app");
  expect(notification("app", "app")).toBe("");
  expect(notification("app", "")).toContain("recovered");
});

it("requires recent verified uploads and rejects future timestamps", () => {
  const now = Date.now();
  expect(driveFresh(now - 1, now)).toBe(true);
  for (const time of [0, NaN, now + 1, now - 36 * 3600000]) expect(driveFresh(time, now)).toBe(false);
});
