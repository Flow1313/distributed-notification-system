import amqp, { Channel, ChannelModel } from "amqplib";
import { env } from "../config/env";
import { NotificationQueueMessage } from "../types/contracts";

let connection: ChannelModel | null = null;
let channel: Channel | null = null;

export async function connectRabbitMQ(): Promise<Channel> {
  if (channel) return channel;

  connection = await amqp.connect(env.rabbitmqUrl);
  channel = await connection.createChannel();
  await channel.prefetch(env.prefetch);

  await channel.assertExchange(env.exchange, "direct", { durable: true });
  await channel.assertQueue(env.emailQueue, {
    durable: true,
    arguments: {
      "x-dead-letter-exchange": env.exchange,
      "x-dead-letter-routing-key": env.failedRoutingKey,
    },
  });
  await channel.assertQueue("failed.queue", { durable: true });

  await channel.bindQueue(env.emailQueue, env.exchange, env.emailRoutingKey);
  await channel.bindQueue("failed.queue", env.exchange, env.failedRoutingKey);

  connection.on("close", () => {
    console.warn("[rabbitmq] connection closed; resetting channel");
    connection = null;
    channel = null;
  });

  return channel;
}

export async function publishRetryMessage(
  msg: NotificationQueueMessage,
  nextRetryCount: number,
  delayMs: number,
  errorReason: string
): Promise<void> {
  const ch = await connectRabbitMQ();

  await new Promise<void>((resolve) => setTimeout(resolve, delayMs));

  const updatedMsg: NotificationQueueMessage = {
    ...msg,
    retry_count: nextRetryCount,
    last_error: errorReason,
  };

  ch.publish(env.exchange, env.emailRoutingKey, Buffer.from(JSON.stringify(updatedMsg)), {
    persistent: true,
    contentType: "application/json",
    messageId: msg.request_id,
    correlationId: msg.correlation_id,
    headers: {
      "x-retry-count": nextRetryCount,
      "x-backoff-ms": delayMs,
    },
  });
}

export async function publishToDeadLetterQueue(
  msg: NotificationQueueMessage,
  errorReason: string
): Promise<void> {
  const ch = await connectRabbitMQ();

  const deadLetterPayload = {
    ...msg,
    failed_at: new Date().toISOString(),
    failure_reason: errorReason,
  };

  ch.publish(env.exchange, env.failedRoutingKey, Buffer.from(JSON.stringify(deadLetterPayload)), {
    persistent: true,
    contentType: "application/json",
    messageId: msg.request_id,
    correlationId: msg.correlation_id,
    headers: {
      "x-retry-count": msg.retry_count,
      "x-failure-reason": errorReason,
    },
  });
}

export async function closeRabbitMQ(): Promise<void> {
  await channel?.close();
  await connection?.close();
  channel = null;
  connection = null;
}
