import { expect, it, vi } from "vitest";
import { GET } from "../app/healthz/route";
import * as db from "../lib/db";
it("maps a database outage to a generic, uncached health response", async () => {
  const read = vi.spyOn(db, "one").mockRejectedValueOnce(Error("Private data"));
  try {
    const res = await GET();
    expect(read).toHaveBeenCalledOnce();
    expect(res.status).toBe(503);
    expect(await res.text()).toBe("unavailable");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  } finally {
    read.mockRestore();
  }
});
