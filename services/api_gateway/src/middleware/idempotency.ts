import { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { redisClient } from "../services/redis";
import { failResponse } from "../types/contracts";

export async function enforceIdempotency(req: Request, res: Response, next: NextFunction): Promise<void> {
  const requestId =
    (req.header("x-request-id") || req.body?.request_id || "").trim();

  if (!requestId) {
    res.status(400).json(
      failResponse("Missing request_id for idempotency", "request_id or x-request-id header is required")
    );
    return;
  }

  const cacheKey = `idempotency:notification:${requestId}`;
  const existingRecord = await redisClient.get(cacheKey);

  if (existingRecord) {
    res.status(409).json(
      failResponse(
        "Duplicate notification request rejected",
        `Request with id '${requestId}' has already been accepted or processed`
      )
    );
    return;
  }

  // Reserve key atomically with TTL so concurrent retries do not double-publish
  const acquired = await redisClient.set(cacheKey, "processing", {
    NX: true,
    EX: env.idempotencyTtlSeconds,
  });

  if (!acquired) {
    res.status(409).json(
      failResponse(
        "Duplicate notification request rejected",
        `Request with id '${requestId}' is already in progress`
      )
    );
    return;
  }

  res.locals.requestId = requestId;
  next();
}