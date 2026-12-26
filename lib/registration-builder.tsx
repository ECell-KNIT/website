"use client";
import { useState } from "react";
import { hasOptions, kinds, type Question } from "./registration-fields";

const presets: [string, Question["kind"], boolean][] = [
  ["Mobile number", "Phone", false],
  ["Startup name", "Short text", true],
  ["Problem statement", "Paragraph", true],
  ["Idea description", "Paragraph", true],
  ["Pitch deck", "PowerPoint", true],
  ["", "Multiple choice", false],
  ["", "Short text", false],
];

export function RegistrationBuilder({ initial }: { initial: Question[] }) {
  const [items, set] = useState(() =>
    initial.map((q, id) => ({
      ...q,
      id,
      choices: q.options.join("\n"),
    })),
  );
  const [next, advance] = useState(items.length);
  function change(id: number, patch: Partial<(typeof items)[number]>) {
    set(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }
  function move(index: number, delta: number) {
    const copy = [...items];
    const [item] = copy.splice(index, 1);
    copy.splice(index + delta, 0, item);
    set(copy);
  }
  return (
    <details className="reg-builder" open={items.length > 0}>
      <summary>Registration form · {items.length} / 20 questions</summary>
      <p>
        For internal registration. Name, email, roll number, branch and year come from the student
        profile. Leave this empty for one-click registration.
      </p>
      <p>
        Choose “Captain only” for shared team answers. Individual participants answer all questions. Team
        questions lock once a team is started.
      </p>
      <input
        type="hidden"
        name="registrationForm"
        value={JSON.stringify(
          items.map(({ label, kind, required, captain, choices }) => ({
            label,
            kind,
            required,
            captain,
            options: hasOptions(kind)
              ? choices
                  .split("\n")
                  .map((x) => x.trim())
                  .filter(Boolean)
              : [],
          })),
        )}
      />
      {items.map((q, i) => (
        <fieldset className="reg-question" key={q.id}>
          <legend>Question {i + 1}</legend>
          <label>
            Question title
            <input
              value={q.label}
              maxLength={140}
              placeholder="What would you like to ask?"
              onChange={(e) => change(q.id, { label: e.target.value })}
            />
          </label>
          <label>
            Answer type
            <select
              value={q.kind}
              onChange={(e) => change(q.id, { kind: e.target.value as Question["kind"] })}
            >
              {kinds.map((kind) => (
                <option key={kind}>{kind}</option>
              ))}
            </select>
          </label>
          {hasOptions(q.kind) && (
            <label>
              Choices · one per line
              <textarea
                rows={4}
                value={q.choices}
                maxLength={3700}
                placeholder={"Option A\nOption B"}
                onChange={(e) => change(q.id, { choices: e.target.value })}
              />
            </label>
          )}
          {q.kind === "PowerPoint" && (
            <p>One .ppt or .pptx up to 4 MB. For larger files, use a URL question.</p>
          )}
          <div className="reg-tools">
            <label className="check-row">
              <input
                type="checkbox"
                checked={q.required}
                onChange={(e) => change(q.id, { required: e.target.checked })}
              />
              Required
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={q.captain}
                onChange={(e) => change(q.id, { captain: e.target.checked })}
              />
              Captain only
            </label>
          </div>
          <div className="reg-tools">
            <button type="button" disabled={!i} onClick={() => move(i, -1)}>
              Move up
            </button>
            <button type="button" disabled={i === items.length - 1} onClick={() => move(i, 1)}>
              Move down
            </button>
            <button type="button" onClick={() => set(items.filter((item) => item.id !== q.id))}>
              Remove
            </button>
          </div>
        </fieldset>
      ))}
      <div className="reg-tools">
        {presets.map(([label, kind, captain]) => (
          <button
            type="button"
            key={label || kind}
            disabled={
              items.length >= 20 || (kind === "PowerPoint" && items.some((q) => q.kind === kind))
            }
            onClick={() => {
              set([
                ...items,
                { id: next, label, kind, captain, required: true, options: [], choices: "" },
              ]);
              advance(next + 1);
            }}
          >
            + {label || (kind === "Multiple choice" ? "MCQ" : "Custom question")}
          </button>
        ))}
      </div>
      <noscript>Enable JavaScript to add or change questions.</noscript>
    </details>
  );
}
