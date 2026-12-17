import nodemailer from "nodemailer";

export function createPasswordResetMailer(env = process.env) {
  const { SMTP_HOST, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASSWORD || !SMTP_FROM) return null;

  const port = Number(env.SMTP_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("SMTP_PORT must be a valid TCP port.");
  }

  const appBaseUrl = env.APP_BASE_URL;
  if (!appBaseUrl) {
    throw new Error("APP_BASE_URL is required when SMTP password-reset email is enabled.");
  }
  const baseUrl = new URL(appBaseUrl);
  if (env.NODE_ENV === "production" && env.ALLOW_DEV_RESET_LINK !== "true" && baseUrl.protocol !== "https:") {
    throw new Error("APP_BASE_URL must use HTTPS in production.");
  }

  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
  });

  return async ({ email, name, resetUrl }) => {
    await transport.sendMail({
      from: SMTP_FROM,
      to: email,
      subject: "Reset your MASEM password",
      text: `Hello ${name},\n\nUse this one-time link to reset your MASEM password. It expires in one hour:\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
      html: `<p>Hello ${escapeHtml(name)},</p><p>Use this one-time link to reset your MASEM password. It expires in one hour:</p><p><a href="${escapeHtml(resetUrl)}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
    });
  };
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}
