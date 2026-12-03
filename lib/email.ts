import nodemailer from "nodemailer";
import { env, emailConfigured } from "@/lib/env";
import { logger } from "@/lib/logger";

/**
 * Email sending. If SMTP is not configured the app stays honest:
 * callers get { sent: false, reason } and must surface an
 * "email not configured" state instead of pretending to send.
 */
export async function sendEmail(to: string, subject: string, text: string, html?: string) {
  if (!emailConfigured()) {
    logger.warn({ to, subject }, "email not configured; message not sent");
    return { sent: false as const, reason: "email_not_configured" as const };
  }
  const transport = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.port === 465,
    auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
  });
  await transport.sendMail({ from: env.smtp.from, to, subject, text, html });
  return { sent: true as const };
}
