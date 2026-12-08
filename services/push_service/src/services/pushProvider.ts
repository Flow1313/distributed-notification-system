import { env } from "../config/env";
import { NotificationQueueMessage, RichPushPayload } from "../types/contracts";

const PUSH_TEMPLATES: Record<string, { title: string; body: string; deep_link?: string }> = {
  welcome_push: {
    title: "Welcome, {{name}}!",
    body: "Your notifications are live on {{user_id}}.",
    deep_link: "/home",
  },
  order_update: {
    title: "Update on order #{{order_id}}",
    body: "Status for {{name}}: {{status}}.",
    deep_link: "/orders/{{order_id}}",
  },
};

export class InvalidDeviceTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidDeviceTokenError";
  }
}

function renderTemplate(raw: string, vars: Record<string, string | number | boolean>): string {
  return raw.replace(/\{\{(\w+)\}\}/g, (_match, key: string) =>
    key in vars ? String(vars[key]) : `{{${key}}}`
  );
}

export function validateDeviceToken(token: string | undefined): string {
  if (!token || typeof token !== "string") {
    throw new InvalidDeviceTokenError("Invalid device token: missing recipient.push_token");
  }

  const trimmed = token.trim();
  if (trimmed.length < 16 || trimmed.length > 512 || /\s/.test(trimmed)) {
    throw new InvalidDeviceTokenError(
      "Invalid device token: token must be 16-512 non-whitespace characters"
    );
  }

  return trimmed;
}

export function buildRichPushPayload(
  msg: NotificationQueueMessage,
  validatedToken: string
): RichPushPayload {
  const tpl = PUSH_TEMPLATES[msg.template_id] || {
    title: `Alert: ${msg.template_id}`,
    body: JSON.stringify(msg.variables),
  };

  const mergedVars: Record<string, string | number | boolean> = {
    ...msg.variables,
    user_id: msg.user_id,
  };

  const title = renderTemplate(tpl.title, mergedVars);
  const body = renderTemplate(tpl.body, mergedVars);
  const deepLink =
    typeof msg.variables.deep_link === "string"
      ? msg.variables.deep_link
      : tpl.deep_link
      ? renderTemplate(tpl.deep_link, mergedVars)
      : undefined;

  const badge =
    typeof msg.variables.badge === "number"
      ? msg.variables.badge
      : Number(msg.variables.badge) || 1;

  return {
    token: validatedToken,
    platform: msg.recipient.platform || "web",
    notification: {
      title,
      body,
      sound: typeof msg.variables.sound === "string" ? msg.variables.sound : "default",
      badge,
    },
    data: {
      notification_id: msg.notification_id,
      correlation_id: msg.correlation_id,
      request_id: msg.request_id,
      user_id: msg.user_id,
      template_id: msg.template_id,
      locale: msg.locale,
      ...(deepLink ? { deep_link: deepLink } : {}),
    },
    options: {
      ttl_seconds: Number(msg.variables.ttl_seconds) || 3600,
      priority: msg.variables.priority === "normal" ? "normal" : "high",
    },
  };
}

export async function sendPushViaProvider(payload: RichPushPayload): Promise<void> {
  if (env.simulateFailureRate > 0 && Math.random() < env.simulateFailureRate) {
    throw new Error("Simulated transient push provider failure");
  }

  console.info(
    `[push_provider] sent push notification_id=${payload.data.notification_id} platform=${payload.platform} token=${payload.token.slice(0, 12)}... title="${payload.notification.title}" body="${payload.notification.body}"`
  );
}
