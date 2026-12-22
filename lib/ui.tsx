import { noticeVersion, purposeFor } from "./consent";
import { randomUUID } from "node:crypto";
import { Children, cloneElement, isValidElement, type ReactNode } from "react";
import type { Draft } from "./retry";
import { formToken, ist } from "./core";
import type { Identity } from "./auth";
import type { Data, Item } from "./db";
export type View = Identity & {
  draft?: Draft;
  lists?: Record<string, Item[]>;
  path: string;
  seed: string;
  query: Data;
  site: Record<string, Data>;
};
export function Arrow() {
  return (
    <svg
      aria-hidden="true"
      width="17"
      height="17"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M4 16 16 4M4 4h12v12" />
    </svg>
  );
}
function refill(children: ReactNode, fields: URLSearchParams): ReactNode {
  return Children.map(children, (child) => {
    if (!isValidElement<{ name: string; type?: string; value?: string; children?: ReactNode }>(child))
      return child;
    const { name, type, children: nested } = child.props;
    if (child.type === Field && type !== "password" && name !== "code")
      return cloneElement(child, {
        value: fields.get(name) ?? (type === "checkbox" ? "" : child.props.value),
      });
    return nested ? cloneElement(child, {}, refill(nested, fields)) : child;
  });
}
export function Form({
  v,
  op,
  children,
  button,
  className = "",
  upload = false,
  danger = false,
}: {
  v: View;
  op: string;
  children?: ReactNode;
  button?: string;
  className?: string;
  upload?: boolean;
  danger?: boolean;
}) {
  const purpose = purposeFor(op);
  const search = new URLSearchParams();
  for (const k of ["parent", "edit", "filter", "q", "role", "status", "date", "page", "group"])
    if (v.query[k]) search.set(k, v.query[k]);
  const back = v.path + (search.size ? "?" + search : "");
  return (
    <form
      className={className}
      action="/submit"
      method="post"
      encType={upload ? "multipart/form-data" : undefined}
      data-confirm={danger ? "yes" : undefined}
    >
      <input type="hidden" name="_back" value={back} />
      <input type="hidden" name="_op" value={op} />
      <input type="hidden" name="_csrf" value={formToken(v.seed, op)} />
      <div className="hp" aria-hidden="true">
        <label>
          Leave this field empty
          <input autoComplete="off" name="website" tabIndex={-1} />
        </label>
      </div>
      {v.draft?.op === op ? refill(children, v.draft.fields) : children}
      {purpose && (
        <div className="consent">
          <a className="textlink" href="/privacy" target="_blank" rel="noopener noreferrer">
            Privacy notice and withdrawal options (opens in a new tab)
          </a>
          <label className="check-row">
            <input
              type="checkbox"
              required
              name="_consent"
              value={noticeVersion(op, v.site.privacy.notice)}
            />
            <span>I agree that E-Cell KNIT may {purpose}.</span>
          </label>
        </div>
      )}
      {button && (
        <button className={danger ? "btn outline" : "btn"} type="submit">
          {button}
          {(op === "idea" || op.startsWith("apply:")) && <Arrow />}
        </button>
      )}
    </form>
  );
}
export function Field({
  name,
  label,
  value = "",
  type = "text",
  options,
  required = true,
  max = 180,
  help,
  placeholder,
}: {
  name: string;
  label: string;
  value?: string;
  type?: string;
  options?: string[] | Record<string, string>;
  required?: boolean;
  max?: number;
  help?: string;
  placeholder?: string;
}) {
  const uid = randomUUID();
  const description = help ? uid + "-help" : undefined;
  if (type === "checkbox") {
    return (
      <div className="field">
        <label className="check-row" htmlFor={uid}>
          <input
            aria-describedby={description}
            id={uid}
            type="checkbox"
            name={name}
            value="yes"
            defaultChecked={value === "yes"}
          />
          <span>{label}</span>
        </label>
        {help && <small id={description} className="helptext">{help}</small>}
      </div>
    );
  }
  const attrs = { "aria-describedby": description, name, id: uid, defaultValue: value, required, "aria-required": required };
  return (
    <div className="field">
      <label htmlFor={uid}>
        {label}
        {required ? " *" : ""}
        {options ? (
          <select {...attrs}>
            <option value="">Choose…</option>
            {Object.entries(
              Array.isArray(options) ? Object.fromEntries(options.map((o) => [o, o])) : options,
            ).map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
        ) : type === "area" ? (
          <textarea {...attrs} rows={5} maxLength={max} placeholder={placeholder} />
        ) : (
          <input
            {...attrs}
            type={type}
            maxLength={max}
            placeholder={placeholder}
            autoComplete={
              type === "password" ? "current-password" :
              name === "username" ? "username" :
              type === "email" ? "email" :
              name === "code" ? "one-time-code" : undefined
            }
          />
        )}
        {help && <small id={description} className="helptext">{help}</small>}
      </label>
    </div>
  );
}
export const empty = (s: string) => <p className="empty">{s}</p>;
export function image(i: Item, alt: string) {
  return i.d.thumb ? (
    <a href={"/images/" + i.d.photo}>
      <img loading="lazy" src={"/images/" + i.d.thumb} alt={alt} />
    </a>
  ) : null;
}
export const when = (d: Data) =>
  ist(d.starts).replace(" IST", "") +
  " – " +
  ist(
    d.ends,
    d.ends.slice(0, 10) === d.starts.slice(0, 10)
      ? { timeStyle: "short" }
      : { dateStyle: "medium", timeStyle: "short" },
  );
