import { closeRabbitMQ, connectRabbitMQ } from "./services/rabbitmq";
import { connectRedis, redisClient } from "./services/redis";
import { startEmailConsumer } from "./workers/emailConsumer";

async function start(): Promise<void> {
  await connectRedis();
  await connectRabbitMQ();
  await startEmailConsumer();
  console.log("[email_service] started and listening for email notifications");

  const shutdown = async () => {
    console.log("[email_service] shutting down...");
    await closeRabbitMQ();
    if (redisClient.isOpen) {
      await redisClient.quit();
    }
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((err) => {
  console.error("[email_service] fatal startup error:", err);
  process.exit(1);
});
