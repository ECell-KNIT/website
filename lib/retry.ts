import { localPath, sign, token } from "./core";

// The custom Node server runs both route bundles. Keep drafts out of URLs, logs and backups.
export type Draft = { op: string; fields: URLSearchParams };
const server = globalThis as typeof globalThis & { formDrafts?: Map<string, Draft> };
server.formDrafts ??= new Map<string, Draft>();
const drafts = server.formDrafts;
const key = (seed: string, sid: string, path: string, nonce: string) =>
  sign(JSON.stringify(["draft", seed, sid, path, nonce]));

export function retryLink(back: string, seed: string, sid: string, op: string, form: FormData) {
  if (localPath(back) === "/") return "/";
  const [path, search] = back.split("?");
  const query = new URLSearchParams(search);
  const fields = new URLSearchParams();
  let size = 0;
  for (const [name, value] of form) {
    if (
      typeof value !== "string" ||
      /^(?:_|website$|version$)|password|otp|code|secret|token|ticket/i.test(name)
    )
      continue;
    if (
      ["password", "otp", "admin_email_send", "admin_email_verify", "magic", "redeem"].includes(op) &&
      !["username", "email"].includes(name)
    )
      continue;
    size += name.length + value.length;
    if (size > 160000 || fields.size >= 500) break;
    fields.append(name, value.replace(/\r\n?/g, "\n"));
  }
  if (!fields.size) return localPath(back);
  const nonce = token(),
    id = key(seed, sid, path, nonce);
  if (drafts.size >= 128) drafts.delete(drafts.keys().next().value!);
  drafts.set(id, { op, fields });
  setTimeout(() => drafts.delete(id), 300000).unref();
  query.set("retry", nonce);
  return path + "?" + query;
}
export function takeDraft(seed: string, sid: string, path: string, nonce: string) {
  const id = key(seed, sid, path, nonce);
  const draft = drafts.get(id);
  drafts.delete(id);
  return draft;
}
