import path from "path";

try {
  process.loadEnvFile(path.resolve(__dirname, "../../../../.env"));
} catch {
  // Ignore if .env is absent; rely on process.env
}

export const env = {
  serviceName: "template_service",
  port: Number(process.env.TEMPLATE_SERVICE_PORT || 8002),
  databaseUrl:
    process.env.DATABASE_URL ||
    `postgresql://${process.env.POSTGRES_USER || "notif_admin"}:${process.env.POSTGRES_PASSWORD || "notif_password"}@${process.env.POSTGRES_HOST || "localhost"}:${process.env.POSTGRES_PORT || 5432}/${process.env.POSTGRES_DB || "notification_system"}`,
};
