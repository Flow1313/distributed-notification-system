import express from "express";
import { env } from "./config/env";
import { checkDbHealth } from "./db/pool";
import { templatesRouter } from "./routes/templates";

const app = express();
app.use(express.json());
app.use(templatesRouter);

async function start(): Promise<void> {
  await checkDbHealth();
  app.listen(env.port, () => {
    console.log(`[template_service] listening on port ${env.port}`);
  });
}

start().catch((err) => {
  console.error("[template_service] fatal startup error:", err);
  process.exit(1);
});
