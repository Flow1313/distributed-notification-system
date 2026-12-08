export const env = {
  serviceName: "email_service",
  redisUrl:
    process.env.REDIS_URL ||
    `redis://${process.env.REDIS_HOST || "localhost"}:${process.env.REDIS_PORT || 6379}`,
  rabbitmqUrl:
    process.env.RABBITMQ_URL ||
    `amqp://${process.env.RABBITMQ_USER || "guest"}:${process.env.RABBITMQ_PASSWORD || "guest"}@${process.env.RABBITMQ_HOST || "localhost"}:${process.env.RABBITMQ_PORT || 5672}`,
  exchange: process.env.RABBITMQ_EXCHANGE || "notifications.direct",
  emailQueue: process.env.EMAIL_QUEUE || "email.queue",
  emailRoutingKey: process.env.EMAIL_ROUTING_KEY || "email.send",
  failedRoutingKey: process.env.FAILED_ROUTING_KEY || "failed.send",
  prefetch: Number(process.env.RABBITMQ_PREFETCH || 10),

  // Retry settings
  maxRetries: Number(process.env.EMAIL_MAX_RETRIES || 3),
  retryBaseDelayMs: Number(process.env.EMAIL_RETRY_BASE_DELAY_MS || 1000),
  retryMaxDelayMs: Number(process.env.EMAIL_RETRY_MAX_DELAY_MS || 15000),

  // Circuit breaker settings
  cbFailureThreshold: Number(process.env.CB_FAILURE_THRESHOLD || 3),
  cbCooldownMs: Number(process.env.CB_COOLDOWN_MS || 10000),
  cbHalfOpenSuccessThreshold: Number(process.env.CB_HALF_OPEN_SUCCESS_THRESHOLD || 1),

  // SMTP / Provider simulation settings
  smtpHost: process.env.SMTP_HOST || "localhost",
  smtpPort: Number(process.env.SMTP_PORT || 1025),
  smtpFrom: process.env.SMTP_FROM || "noreply@notifications.local",
  simulateFailureRate: Number(process.env.SIMULATE_EMAIL_FAILURE_RATE || 0),
};
