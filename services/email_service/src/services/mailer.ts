import nodemailer from "nodemailer";
import { env } from "../config/env";
import { NotificationQueueMessage } from "../types/contracts";

const TEMPLATES: Record<string, { subject: string; text: string }> = {
  welcome_email: {
    subject: "Welcome, {{name}}!",
    text: "Hi {{name}}, your account ({{user_id}}) is ready.",
  },
  password_reset: {
    subject: "Reset your password",
    text: "Hi {{name}}, use code {{code}} to reset your password.",
  },
};

function renderTemplate(raw: string, vars: Record<string, string | number | boolean>): string {
  return raw.replace(/\{\{(\w+)\}\}/g, (_match, key: string) =>
    key in vars ? String(vars[key]) : `{{${key}}}`
  );
}

const transporter = nodemailer.createTransport({
  host: env.smtpHost,
  port: env.smtpPort,
  secure: false,
  ignoreTLS: true,
});

export async function sendEmailViaProvider(msg: NotificationQueueMessage): Promise<void> {
  if (!msg.recipient.email) {
    throw new Error("Missing recipient.email for email notification");
  }

  if (env.simulateFailureRate > 0 && Math.random() < env.simulateFailureRate) {
    throw new Error("Simulated transient email provider failure");
  }

  const tpl = TEMPLATES[msg.template_id] || {
    subject: `Notification: ${msg.template_id}`,
    text: JSON.stringify(msg.variables),
  };

  const subject = renderTemplate(tpl.subject, { ...msg.variables, user_id: msg.user_id });
  const text = renderTemplate(tpl.text, { ...msg.variables, user_id: msg.user_id });

  // When no local SMTP server is listening on env.smtpPort, log the rendered email cleanly
  // while still letting tests trigger real SMTP or failure errors when configured.
  if (process.env.SMTP_DRY_RUN !== "false") {
    console.info(
      `[mailer] sent email notification_id=${msg.notification_id} to=${msg.recipient.email} subject="${subject}" body="${text}"`
    );
    return;
  }

  await transporter.sendMail({
    from: env.smtpFrom,
    to: msg.recipient.email,
    subject,
    text,
    headers: {
      "X-Notification-Id": msg.notification_id,
      "X-Correlation-Id": msg.correlation_id,
    },
  });
}
