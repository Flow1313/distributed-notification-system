import { Router, Request, Response } from "express";
import crypto from "crypto";
import { pool } from "../db/pool";
import { errEnvelope, okEnvelope } from "../types/contracts";

export const usersRouter = Router();

usersRouter.get("/health", async (_req: Request, res: Response) => {
  try {
    await pool.query("SELECT 1");
    res.status(200).json(okEnvelope({ service: "user_service", status: "healthy" }, "Service healthy"));
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    res.status(503).json(errEnvelope(reason, "Database unavailable"));
  }
});

usersRouter.post("/api/v1/users", async (req: Request, res: Response) => {
  const {
    user_id,
    full_name,
    email,
    push_token,
    push_platform,
    preferred_locale = "en",
    preferences = {},
  } = req.body ?? {};

  if (!full_name || typeof full_name !== "string") {
    res.status(400).json(errEnvelope("full_name is required", "Invalid user payload"));
    return;
  }

  const resolvedUserId =
    typeof user_id === "string" && user_id.trim()
      ? user_id.trim()
      : `usr_${crypto.randomUUID()}`;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const userInsert = await client.query(
      `INSERT INTO users (user_id, full_name, email, push_token, push_platform, preferred_locale)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING user_id, full_name, email, push_token, push_platform, preferred_locale, is_active, created_at, updated_at`,
      [
        resolvedUserId,
        full_name.trim(),
        email ?? null,
        push_token ?? null,
        push_platform ?? null,
        preferred_locale,
      ]
    );

    const prefInsert = await client.query(
      `INSERT INTO user_notification_preferences
         (user_id, email_enabled, push_enabled, quiet_hours_start, quiet_hours_end, timezone)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING user_id, email_enabled, push_enabled, quiet_hours_start, quiet_hours_end, timezone, updated_at`,
      [
        resolvedUserId,
        preferences.email_enabled ?? true,
        preferences.push_enabled ?? true,
        preferences.quiet_hours_start ?? null,
        preferences.quiet_hours_end ?? null,
        preferences.timezone ?? "UTC",
      ]
    );

    await client.query("COMMIT");

    res.status(201).json(
      okEnvelope(
        {
          user: userInsert.rows[0],
          preferences: prefInsert.rows[0],
        },
        "User created with notification preferences"
      )
    );
  } catch (err) {
    await client.query("ROLLBACK");
    const reason = err instanceof Error ? err.message : String(err);
    const status = reason.includes("duplicate key") ? 409 : 500;
    res.status(status).json(errEnvelope(reason, "Failed to create user"));
  } finally {
    client.release();
  }
});

usersRouter.get("/api/v1/users/:user_id", async (req: Request, res: Response) => {
  const { user_id } = req.params;
  try {
    const result = await pool.query(
      `SELECT u.user_id, u.full_name, u.email, u.push_token, u.push_platform,
              u.preferred_locale, u.is_active, u.created_at, u.updated_at,
              p.email_enabled, p.push_enabled, p.quiet_hours_start, p.quiet_hours_end, p.timezone
       FROM users u
       LEFT JOIN user_notification_preferences p ON p.user_id = u.user_id
       WHERE u.user_id = $1`,
      [user_id]
    );

    if (result.rows.length === 0) {
      res.status(404).json(errEnvelope("User not found", "No user record found"));
      return;
    }

    res.status(200).json(okEnvelope(result.rows[0], "User profile retrieved"));
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    res.status(500).json(errEnvelope(reason, "Failed to retrieve user"));
  }
});

usersRouter.get("/api/v1/users/:user_id/preferences", async (req: Request, res: Response) => {
  const { user_id } = req.params;
  try {
    const result = await pool.query(
      `SELECT user_id, email_enabled, push_enabled, quiet_hours_start, quiet_hours_end, timezone, updated_at
       FROM user_notification_preferences
       WHERE user_id = $1`,
      [user_id]
    );

    if (result.rows.length === 0) {
      res.status(404).json(errEnvelope("Preferences not found", "User preferences not found"));
      return;
    }

    res.status(200).json(okEnvelope(result.rows[0], "User preferences retrieved"));
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    res.status(500).json(errEnvelope(reason, "Failed to retrieve preferences"));
  }
});

usersRouter.put("/api/v1/users/:user_id/preferences", async (req: Request, res: Response) => {
  const { user_id } = req.params;
  const { email_enabled, push_enabled, quiet_hours_start, quiet_hours_end, timezone } =
    req.body ?? {};

  try {
    const existing = await pool.query(
      `SELECT user_id, email_enabled, push_enabled, quiet_hours_start, quiet_hours_end, timezone
       FROM user_notification_preferences
       WHERE user_id = $1`,
      [user_id]
    );

    if (existing.rows.length === 0) {
      res.status(404).json(errEnvelope("Preferences not found", "User preferences not found"));
      return;
    }

    const current = existing.rows[0];
    const updated = await pool.query(
      `UPDATE user_notification_preferences
       SET email_enabled = $2,
           push_enabled = $3,
           quiet_hours_start = $4,
           quiet_hours_end = $5,
           timezone = $6,
           updated_at = NOW()
       WHERE user_id = $1
       RETURNING user_id, email_enabled, push_enabled, quiet_hours_start, quiet_hours_end, timezone, updated_at`,
      [
        user_id,
        email_enabled ?? current.email_enabled,
        push_enabled ?? current.push_enabled,
        quiet_hours_start !== undefined ? quiet_hours_start : current.quiet_hours_start,
        quiet_hours_end !== undefined ? quiet_hours_end : current.quiet_hours_end,
        timezone ?? current.timezone,
      ]
    );

    res.status(200).json(okEnvelope(updated.rows[0], "User preferences updated"));
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    res.status(500).json(errEnvelope(reason, "Failed to update preferences"));
  }
});
