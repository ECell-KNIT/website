import { sign, token } from "./core";
import { rows, one, sql } from "./db";
import { cookie } from "./security";

export const rememberedSeconds = 30 * 24 * 60 * 60;
export const rotationDue = sql`remembered and rotated_at <= clock_timestamp() - interval '4 hours'`;

// Display hints only. Don't retain the visitor's raw UA, IP or a fingerprint.
export function deviceLabel(agent: string) {
  const browser = /Edg(?:e|A|iOS)?\//.test(agent)
    ? "Edge"
    : /OPR\//.test(agent)
      ? "Opera"
      : /Firefox|FxiOS/.test(agent)
        ? "Firefox"
        : /Chrome|CriOS/.test(agent)
          ? "Chrome"
          : /Safari/.test(agent)
            ? "Safari"
            : "Browser";
  const system = /iPhone|iPad|iPod/.test(agent)
    ? "iOS"
    : /Android/.test(agent)
      ? "Android"
      : /Windows/.test(agent)
        ? "Windows"
        : /Macintosh/.test(agent)
          ? "macOS"
          : /Linux/.test(agent)
            ? "Linux"
            : "";
  return system ? browser + " on " + system : browser;
}

// Only the winning request sends a replacement. Never move the original deadline
// or reset the CSRF seed, which may still be in use by other tabs.
export async function rotateRemembered(sid: string) {
  const value = token();
  const result = await one<{ remaining: number }>(sql`
    update sessions set token=${sign("session:" + value)}, rotated_at=clock_timestamp()
    where token=${sign("session:" + sid)} and kind='student' and ${rotationDue}
      and expires > clock_timestamp() + interval '1 second'
    returning floor(extract(epoch from expires - clock_timestamp()))::int as remaining`);
  if (result) return cookie("sid", value, result.remaining);
}

type Device = {
  device_id: string;
  device_label: string;
  expires: Date;
  remembered: boolean;
  current_device: boolean;
};

export function activeDevices(student: string, sid: string) {
  return rows<Device>(sql`
    select device_id, device_label, expires, remembered, token=${sign("session:" + sid)} as current_device
    from sessions where student=${student} and kind='student' and expires>clock_timestamp()
    order by current_device desc, issued_at desc`);
}

export async function revokeDevice(student: string, sid: string, device: string) {
  // A simultaneous submission on that device can hold its session row while
  // waiting for the same student lock. Report a conflict instead of deadlocking.
  return !!(await one(sql`
    delete from sessions where device_id in (
      select device_id from sessions where student=${student} and kind='student'
      and device_id=${device} and token<>${sign("session:" + sid)}
      and expires>clock_timestamp() for update skip locked
    ) returning device_id`));
}
