import { z } from "zod";

const position = z.number().min(5).max(95);
export const certificateLayoutSchema = z.strictObject({
  nameX: position,
  nameY: position,
  nameSize: z.number().min(2).max(8),
  codeX: position,
  codeY: position,
  qrX: position,
  qrY: position,
  qrSize: z.number().min(9).max(20),
  ink: z.enum(["dark", "light"]),
});
export type CertificateLayout = z.infer<typeof certificateLayoutSchema>;
export const defaultLayout: CertificateLayout = {
  nameX: 50, nameY: 46, nameSize: 5, codeX: 40, codeY: 89,
  qrX: 85, qrY: 82, qrSize: 13, ink: "dark",
};
export function certificateLayout(raw?: string): CertificateLayout {
  return raw ? certificateLayoutSchema.parse(JSON.parse(raw)) : defaultLayout;
}
