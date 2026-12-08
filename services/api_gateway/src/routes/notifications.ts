import { Router, Request, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import { z } from "zod";
import { enforceIdempotency } from "../middleware/idempotency";
import { publishNotification } from "../services/rabbitmq";
import { redisClient } from "../services/redis";
import { failResponse, NotificationQueueMessage, okResponse } from "../types/contracts";

export const notificationsRouter = Router();

const createNotificationSchema = z.object({
  request_id: z.string().min(1).optional(),
  correlation_id: z.string().min(1).optional(),
  user_id: z.string().min(1),
  channel: z.enum(["email", "push"]),
  template_id: z.string().min(1),
  locale: z.string().min(2).max(10).default("en"),
  recipient: z.object({
    email: z.string().email().optional(),
    push_token: z.string().min(1).optional(),
  }),
  variables: z.record(z.union([z.string(), z.number(), z.boolean()])).default({}),
});

notificationsRouter.post(
  "/api/v1/notifications",
  enforceIdempotency,
  async (req: Request, res: Response) => {
    const parsed = createNotificationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json(
        failResponse("Invalid notification payload", parsed.error.issues.map((i) => i.message).join("; "))
      );
      return;
    }

    const input = parsed.data;
    if (input.channel === "email" && !input.recipient.email) {
      res.status(400).json(
        failResponse("Missing email recipient", "recipient.email is required when channel is 'email'")
      );
      return;
    }
    if (input.channel === "push" && !input.recipient.push_token) {
      res.status(400).json(
        failResponse("Missing push token", "recipient.push_token is required when channel is 'push'")
      );
      return;
    }

    const requestId: string = res.locals.requestId;
    const correlationId = input.correlation_id || req.header("x-correlation-id") || `corr_${uuidv4()}`;
    const notificationId = `ntf_${uuidv4()}`;

    const message: NotificationQueueMessage = {
      request_id: requestId,
      correlation_id: correlationId,
      notification_id: notificationId,
      user_id: input.user_id,
      channel: input.channel,
      template_id: input.template_id,
      locale: input.locale,
      recipient: input.recipient,
      variables: input.variables,
      retry_count: 0,
      created_at: new Date().toISOString(),
    };

    try {
      await publishNotification(message);

      const statusRecord = {
        notification_id: notificationId,
        request_id: requestId,
        correlation_id: correlationId,
        user_id: input.user_id,
        channel: input.channel,
        status: "queued",
        updated_at: new Date().toISOString(),
      };

      await redisClient.set(`notification:status:${notificationId}`, JSON.stringify(statusRecord), {
        EX: 86400,
      });
      await redisClient.set(`idempotency:notification:${requestId}`, notificationId, {
        EX: 86400,
      });

      res.status(202).json(okResponse(statusRecord, "Notification accepted and queued"));
    } catch (err) {
      await redisClient.del(`idempotency:notification:${requestId}`);
      console.error("[notifications] failed to publish message:", err);
      res.status(503).json(
        failResponse("Failed to enqueue notification", "Message broker unavailable")
      );
    }
  }
);

notificationsRouter.get("/api/v1/notifications/:notification_id", async (req: Request, res: Response) => {
  const { notification_id } = req.params;
  const raw = await redisClient.get(`notification:status:${notification_id}`);

  if (!raw) {
    res.status(404).json(failResponse("Notification not found", "No notification with that ID exists"));
    return;
  }

  res.status(200).json(okResponse(JSON.parse(raw), "Notification status retrieved"));
});