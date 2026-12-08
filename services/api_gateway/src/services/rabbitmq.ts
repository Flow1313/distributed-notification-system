import amqp, { Channel, ChannelModel } from "amqplib";
import { env } from "../config/env";
import { NotificationQueueMessage } from "../types/contracts";

let connection: ChannelModel | null = null;
let channel: Channel | null = null;

export async function connectRabbitMQ(): Promise<void> {
  if (channel) return;

  connection = await amqp.connect(env.rabbitmqUrl);
  channel = await connection.createChannel();

  await channel.assertExchange(env.exchange, "direct", { durable: true });
  await channel.assertQueue("email.queue", {
    durable: true,
    arguments: {
      "x-dead-letter-exchange": env.exchange,
      "x-dead-letter-routing-key": "failed.send",
    },
  });
  await channel.assertQueue("push.queue", {
    durable: true,
    arguments: {
      "x-dead-letter-exchange": env.exchange,
      "x-dead-letter-routing-key": "failed.send",
    },
  });
  await channel.assertQueue("failed.queue", { durable: true });

  await channel.bindQueue("email.queue", env.exchange, "email.send");
  await channel.bindQueue("push.queue", env.exchange, "push.send");
  await channel.bindQueue("failed.queue", env.exchange, "failed.send");

  connection.on("close", () => {
    console.warn("[rabbitmq] connection closed; resetting channel");
    connection = null;
    channel = null;
  });
}

export async function publishNotification(message: NotificationQueueMessage): Promise<void> {
  if (!channel) {
    await connectRabbitMQ();
  }

  const routingKey = message.channel === "email" ? "email.send" : "push.send";
  const payload = Buffer.from(JSON.stringify(message));

  channel!.publish(env.exchange, routingKey, payload, {
    persistent: true,
    contentType: "application/json",
    messageId: message.request_id,
    correlationId: message.correlation_id,
    headers: {
      "x-retry-count": message.retry_count,
    },
  });
}

export async function closeRabbitMQ(): Promise<void> {
  await channel?.close();
  await connection?.close();
  channel = null;
  connection = null;
}