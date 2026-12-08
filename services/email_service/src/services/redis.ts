import { createClient } from "redis";
import { env } from "../config/env";
import { NotificationStatus, NotificationStatusRecord } from "../types/contracts";

export const redisClient = createClient({ url: env.redisUrl });

redisClient.on("error", (err) => {
  console.error("[redis] connection error:", err);
});

export async function connectRedis(): Promise<void> {
  if (!redisClient.isOpen) {
    await redisClient.connect();
  }
}

export async function updateNotificationStatus(
  notificationId: string,
  status: NotificationStatus,
  extra?: { retry_count?: number; error?: string; fallbackMeta?: Partial<NotificationStatusRecord> }
): Promise<void> {
  const key = `notification:status:${notificationId}`;
  const existingRaw = await redisClient.get(key);

  const base: NotificationStatusRecord = existingRaw
    ? JSON.parse(existingRaw)
    : {
        notification_id: notificationId,
        request_id: extra?.fallbackMeta?.request_id || "unknown",
        correlation_id: extra?.fallbackMeta?.correlation_id || "unknown",
        user_id: extra?.fallbackMeta?.user_id || "unknown",
        channel: "email",
        status,
        updated_at: new Date().toISOString(),
      };

  const updated: NotificationStatusRecord = {
    ...base,
    status,
    ...(extra?.retry_count !== undefined ? { retry_count: extra.retry_count } : {}),
    ...(extra?.error !== undefined ? { error: extra.error } : {}),
    updated_at: new Date().toISOString(),
  };

  await redisClient.set(key, JSON.stringify(updated), { EX: 86400 });
}
