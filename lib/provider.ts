export const functionsMode = () => process.env.VERCEL === "1" || process.env.KNIT_FUNCTIONS === "1";
export const resendEnabled = () => process.env.MAIL_PROVIDER === "resend";
export const mailEnabled = () =>
  resendEnabled()
    ? Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM)
    : Boolean(process.env.SMTP_HOST);
export const databaseMedia = () => functionsMode() || process.env.MEDIA_STORAGE === "postgres";
