import { z } from "zod";

export const kinds = [
  "Short text",
  "Paragraph",
  "Phone",
  "Email",
  "Number",
  "URL",
  "Date",
  "Multiple choice",
  "Checkboxes",
  "Dropdown",
  "PowerPoint",
] as const;
export const hasOptions = (kind: string) => ["Multiple choice", "Checkboxes", "Dropdown"].includes(kind);
export const questionsSchema = z
  .array(
    z.strictObject({
      label: z.string().trim().min(1).max(140),
      kind: z.enum(kinds),
      required: z.boolean(),
      captain: z.boolean(),
      options: z.array(z.string().trim().min(1).max(120)).max(30),
    }),
  )
  .max(20);
export type Question = z.infer<typeof questionsSchema>[number];
export function questions(raw?: string): Question[] {
  return raw ? questionsSchema.parse(JSON.parse(raw)) : [];
}
