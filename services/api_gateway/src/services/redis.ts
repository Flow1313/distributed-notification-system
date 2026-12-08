import { createClient } from "redis";
import { env } from "../config/env";

export const redisClient = createClient({ url: env.redisUrl });

redisClient.on("error", (err) => {
  console.error("[redis] connection error:", err);
});

export async function connectRedis(): Promise<void> {
  if (!redisClient.isOpen) {
    await redisClient.connect();
  }
}