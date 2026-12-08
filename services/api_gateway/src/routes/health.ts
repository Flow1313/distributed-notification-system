import { Router, Request, Response } from "express";
import { redisClient } from "../services/redis";
import { okResponse } from "../types/contracts";

export const healthRouter = Router();

healthRouter.get("/health", async (_req: Request, res: Response) => {
  const redisHealthy = redisClient.isOpen && (await redisClient.ping()) === "PONG";

  res.status(redisHealthy ? 200 : 503).json(
    okResponse(
      {
        service: "api_gateway",
        status: redisHealthy ? "healthy" : "degraded",
        redis: redisHealthy ? "up" : "down",
        timestamp: new Date().toISOString(),
      },
      "Health check completed"
    )
  );
});