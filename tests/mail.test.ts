import { createServer } from "node:net";
import { expect, it, vi } from "vitest";
it("delivers a QR attachment and list headers through a disposable local SMTP listener", async () => {
  let transcript = "";
  const server = createServer((socket) => {
    socket.setEncoding("utf8");
    socket.write("220 local ready\r\n");
    let buffer = "",
      data = false;
    socket.on("data", (chunk) => {
      buffer += chunk;
      while (buffer.includes("\r\n")) {
        const idx = buffer.indexOf("\r\n");
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        if (data && line !== ".") {
          transcript += line + "\n";
          continue;
        }
        if (line === "DATA") {
          data = true;
          socket.write("354 send mail\r\n");
          continue;
        }
        if (line === "QUIT") {
          socket.end("221 bye\r\n");
          continue;
        }
        data = false;
        socket.write("250 ok\r\n");
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  try {
    vi.stubEnv("SMTP_HOST", "127.0.0.1");
    vi.stubEnv("SMTP_FROM", "sender@example.org");
    vi.stubEnv("SMTP_PORT", String(address.port));
    vi.stubEnv("SMTP_PLAIN", "1");
    vi.stubEnv("SMTP_USER", "");
    vi.stubEnv("SMTP_SECURE", "0");
    const { deliver } = await import("../lib/delivery");
    await deliver({
      to: "receiver@example.org",
      subject: "Event",
      body: "Ticket",
      ticket: "signed-ticket",
      unsubscribe: "https://example.org/unsubscribe",
    });
    expect(transcript).toContain("ticket.png");
    expect(transcript).toContain("List-Unsubscribe-Post: List-Unsubscribe=One-Click");
  } finally {
    server.close();
    vi.unstubAllEnvs();
  }
});
