import type { Data } from "./db";
import { questions } from "./registration-fields";
import { formVersion } from "./registration";
import { Field } from "./ui";

export function RegistrationInputs({ event, member = false }: { event: Data; member?: boolean }) {
  if (!event.registrationForm) return null;
  return (
    <>
      <input type="hidden" name="registrationVersion" value={formVersion(event)} />
      {questions(event.registrationForm).map((q, i) => {
        if (member && q.captain) return null;
        const name = "answer" + i;
        const label = q.label + (event.teamSize && q.captain ? " (captain only)" : "");
        if (q.kind === "PowerPoint")
          return (
            <div className="field" key={name}>
              <label>
                {label}
                {q.required && " *"}
                <input name={name} type="file" accept=".ppt,.pptx" required={q.required} />
              </label>
              <small>.ppt or .pptx · up to 4 MB. Reattach after a failed submission.</small>
            </div>
          );
        if (q.kind === "Multiple choice" || q.kind === "Checkboxes") {
          const single = q.kind === "Multiple choice";
          return (
            <fieldset key={name} className="reg-options">
              <legend>
                {label}
                {q.required && " *"} · {single ? "Choose one" : "Select all that apply"}
              </legend>
              {q.options.map((option) => (
                <label key={option} className="check-row">
                  <input
                    name={name}
                    type={single ? "radio" : "checkbox"}
                    value={option}
                    required={single && q.required}
                  />
                  <span>{option}</span>
                </label>
              ))}
              {single && !q.required && (
                <label className="check-row">
                  <input name={name} type="radio" value="" />
                  Skip
                </label>
              )}
            </fieldset>
          );
        }
        const type =
          ({ Paragraph: "area", Phone: "tel", Email: "email", URL: "url", Date: "date" } as Data)[
            q.kind
          ] || "text";
        return (
          <Field
            key={name}
            name={name}
            label={label}
            type={type}
            required={q.required}
            options={q.kind === "Dropdown" ? q.options : undefined}
            max={type === "area" ? 2500 : type === "url" ? 1000 : 250}
            help={
              q.kind === "Number" ? "Enter a number." : type === "url" ? "Use an HTTPS link." : undefined
            }
          />
        );
      })}
    </>
  );
}
