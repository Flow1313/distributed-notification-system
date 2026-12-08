export const env = {
  port: Number(process.env.API_GATEWAY_PORT || 8000),
  redisUrl: process.env.REDIS_URL || `redis://${process.env.REDIS_HOST || "localhost"}:${process.env.REDIS_PORT || 6379}`,
  rabbitmqUrl:
    process.env.RABBITMQ_URL ||
    `amqp://${process.env.RABBITMQ_USER || "guest"}:${process.env.RABBITMQ_PASSWORD || "guest"}@${process.env.RABBITMQ_HOST || "localhost"}:${process.env.RABBITMQ_PORT || 5672}`,
  exchange: process.env.RABBITMQ_EXCHANGE || "notifications.direct",
  idempotencyTtlSeconds: Number(process.env.IDEMPOTENCY_TTL_SECONDS || 86400),
};