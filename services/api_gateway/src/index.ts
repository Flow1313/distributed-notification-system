import express, { NextFunction, Request, Response } from "express";
import { env } from "./config/env";
import { healthRouter } from "./routes/health";
import { notificationsRouter } from "./routes/notifications";
import { closeRabbitMQ, connectRabbitMQ } from "./services/rabbitmq";
import { connectRedis, redisClient } from "./services/redis";
import { failResponse } from "./types/contracts";

const app = express();
app.use(express.json());

app.use(healthRouter);
app.use(notificationsRouter);

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error("[api_gateway] unhandled error:", err);
  res.status(500).json(failResponse("Internal server error", err.message));
});

async function start(): Promise<void> {
  await connectRedis();
  await connectRabbitMQ();

  const server = app.listen(env.port, () => {
    console.log(`[api_gateway] listening on port ${env.port}`);
  });

  const shutdown = async () => {
    server.close();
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
  console.error("[api_gateway] startup failed:", err);
  process.exit(1);
});