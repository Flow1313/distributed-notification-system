import express from "express";
import { env } from "./config/env";
import { checkDbHealth } from "./db/pool";
import { usersRouter } from "./routes/users";

const app = express();
app.use(express.json());
app.use(usersRouter);

async function start(): Promise<void> {
  await checkDbHealth();
  app.listen(env.port, () => {
    console.log(`[user_service] listening on port ${env.port}`);
  });
}

start().catch((err) => {
  console.error("[user_service] fatal startup error:", err);
  process.exit(1);
});
