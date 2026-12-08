import { ConsumeMessage } from "amqplib";
import { env } from "../config/env";
import { CircuitBreaker } from "../resilience/circuitBreaker";
import {
  buildRichPushPayload,
  InvalidDeviceTokenError,
  sendPushViaProvider,
  validateDeviceToken,
} from "../services/pushProvider";
import {
  connectRabbitMQ,
  publishRetryMessage,
  publishToDeadLetterQueue,
} from "../services/rabbitmq";
import { updateNotificationStatus } from "../services/redis";
import { NotificationQueueMessage } from "../types/contracts";

const pushCircuitBreaker = new CircuitBreaker("push_provider", {
  failureThreshold: env.cbFailureThreshold,
  cooldownMs: env.cbCooldownMs,
  halfOpenSuccessThreshold: env.cbHalfOpenSuccessThreshold,
});

function computeBackoffMs(retryNumber: number): number {
  const exponential = env.retryBaseDelayMs * Math.pow(2, Math.max(0, retryNumber - 1));
  const jitter = Math.floor(Math.random() * 200);
  return Math.min(env.retryMaxDelayMs, exponential + jitter);
}

async function handleMessage(rawMsg: ConsumeMessage | null): Promise<void> {
  if (!rawMsg) return;
  const ch = await connectRabbitMQ();

  let parsed: NotificationQueueMessage;
  try {
    parsed = JSON.parse(rawMsg.content.toString("utf8")) as NotificationQueueMessage;
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Invalid JSON payload";
    console.error(`[push_consumer] malformed message, routing to DLQ: ${reason}`);
    await publishToDeadLetterQueue(
      {
        request_id: rawMsg.properties.messageId || "unknown",
        correlation_id: rawMsg.properties.correlationId || "unknown",
        notification_id: "unknown",
        user_id: "unknown",
        channel: "push",
        template_id: "unknown",
        locale: "en",
        recipient: {},
        variables: {},
        retry_count: 0,
        created_at: new Date().toISOString(),
      },
      reason
    );
    ch.ack(rawMsg);
    return;
  }

  const currentRetry = parsed.retry_count ?? 0;

  try {
    const validatedToken = validateDeviceToken(parsed.recipient?.push_token);
    const richPayload = buildRichPushPayload(parsed, validatedToken);

    await pushCircuitBreaker.execute(() => sendPushViaProvider(richPayload));

    await updateNotificationStatus(parsed.notification_id, "delivered", {
      retry_count: currentRetry,
      fallbackMeta: parsed,
    });

    console.info(
      `[push_consumer] delivered notification_id=${parsed.notification_id} retry_count=${currentRetry}`
    );
    ch.ack(rawMsg);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const isPermanentFailure = err instanceof InvalidDeviceTokenError;

    if (!isPermanentFailure && currentRetry < env.maxRetries) {
      const nextRetry = currentRetry + 1;
      const delayMs = computeBackoffMs(nextRetry);

      console.warn(
        `[push_consumer] retry ${nextRetry}/${env.maxRetries} in ${delayMs}ms for notification_id=${parsed.notification_id}: ${errorMessage}`
      );

      await updateNotificationStatus(parsed.notification_id, "retrying", {
        retry_count: nextRetry,
        error: errorMessage,
        fallbackMeta: parsed,
      });

      await publishRetryMessage(parsed, nextRetry, delayMs, errorMessage);
      ch.ack(rawMsg);
      return;
    }

    console.error(
      `[push_consumer] routing to DLQ for notification_id=${parsed.notification_id}: ${errorMessage}`
    );

    await publishToDeadLetterQueue(parsed, errorMessage);
    await updateNotificationStatus(parsed.notification_id, "failed", {
      retry_count: currentRetry,
      error: errorMessage,
      fallbackMeta: parsed,
    });

    ch.ack(rawMsg);
  }
}

export async function startPushConsumer(): Promise<void> {
  const ch = await connectRabbitMQ();
  await ch.consume(env.pushQueue, (msg) => {
    void handleMessage(msg);
  });
  console.log(`[push_consumer] consuming from queue '${env.pushQueue}'`);
}
