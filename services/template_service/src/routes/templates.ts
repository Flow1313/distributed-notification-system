import { Router, Request, Response } from "express";
import crypto from "crypto";
import { pool } from "../db/pool";
import { errEnvelope, okEnvelope } from "../types/contracts";

export const templatesRouter = Router();

function interpolate(text: string | null, vars: Record<string, unknown>): string | null {
  if (text === null) return null;
  return text.replace(/\{\{(\w+)\}\}/g, (_match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : `{{${key}}}`
  );
}

templatesRouter.get("/health", async (_req: Request, res: Response) => {
  try {
    await pool.query("SELECT 1");
    res
      .status(200)
      .json(okEnvelope({ service: "template_service", status: "healthy" }, "Service healthy"));
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    res.status(503).json(errEnvelope(reason, "Database unavailable"));
  }
});

templatesRouter.get("/api/v1/templates", async (req: Request, res: Response) => {
  const limit = Math.max(1, Math.min(100, Number(req.query.limit || 20)));
  const page = Math.max(1, Number(req.query.page || 1));
  const offset = (page - 1) * limit;

  try {
    const countRes = await pool.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM notification_templates WHERE is_active = TRUE"
    );
    const total = Number(countRes.rows[0]?.count || 0);

    const rowsRes = await pool.query(
      `SELECT t.template_id, t.template_key, t.channel, t.default_locale, t.description,
              COALESCE(
                json_agg(
                  json_build_object(
                    'locale', tr.locale,
                    'subject', tr.subject,
                    'title', tr.title,
                    'body', tr.body,
                    'required_variables', tr.required_variables
                  )
                ) FILTER (WHERE tr.id IS NOT NULL),
                '[]'::json
              ) AS translations
       FROM notification_templates t
       LEFT JOIN notification_template_translations tr ON tr.template_key = t.template_key
       WHERE t.is_active = TRUE
       GROUP BY t.template_id
       ORDER BY t.template_key ASC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    res.status(200).json(
      okEnvelope(rowsRes.rows, "Templates retrieved", {
        total,
        limit,
        page,
        total_pages: totalPages,
        has_next: page < totalPages,
        has_previous: page > 1,
      })
    );
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    res.status(500).json(errEnvelope(reason, "Failed to list templates"));
  }
});

templatesRouter.post("/api/v1/templates", async (req: Request, res: Response) => {
  const {
    template_id,
    template_key,
    channel,
    default_locale = "en",
    description = "",
    translations = [],
  } = req.body ?? {};

  if (!template_key || !channel || !["email", "push"].includes(channel)) {
    res
      .status(400)
      .json(errEnvelope("template_key and valid channel (email|push) are required", "Invalid template payload"));
    return;
  }

  const resolvedId =
    typeof template_id === "string" && template_id.trim()
      ? template_id.trim()
      : `tpl_${crypto.randomUUID()}`;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const tplRes = await client.query(
      `INSERT INTO notification_templates (template_id, template_key, channel, default_locale, description)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING template_id, template_key, channel, default_locale, description, is_active, created_at, updated_at`,
      [resolvedId, String(template_key).trim(), channel, default_locale, description]
    );

    for (const item of Array.isArray(translations) ? translations : []) {
      if (!item?.locale || !item?.body) continue;
      await client.query(
        `INSERT INTO notification_template_translations
           (template_key, locale, subject, title, body, required_variables)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         ON CONFLICT (template_key, locale) DO UPDATE
         SET subject = EXCLUDED.subject,
             title = EXCLUDED.title,
             body = EXCLUDED.body,
             required_variables = EXCLUDED.required_variables,
             updated_at = NOW()`,
        [
          String(template_key).trim(),
          String(item.locale).trim(),
          item.subject ?? null,
          item.title ?? null,
          String(item.body),
          JSON.stringify(Array.isArray(item.required_variables) ? item.required_variables : []),
        ]
      );
    }

    await client.query("COMMIT");
    res.status(201).json(okEnvelope(tplRes.rows[0], "Template created"));
  } catch (err) {
    await client.query("ROLLBACK");
    const reason = err instanceof Error ? err.message : String(err);
    const status = reason.includes("duplicate key") ? 409 : 500;
    res.status(status).json(errEnvelope(reason, "Failed to create template"));
  } finally {
    client.release();
  }
});

templatesRouter.post("/api/v1/templates/:template_key/render", async (req: Request, res: Response) => {
  const { template_key } = req.params;
  const { locale = "en", variables = {} } = req.body ?? {};

  try {
    const tplRes = await pool.query(
      `SELECT template_key, channel, default_locale
       FROM notification_templates
       WHERE template_key = $1 AND is_active = TRUE`,
      [template_key]
    );

    if (tplRes.rows.length === 0) {
      res.status(404).json(errEnvelope("Template not found", "Template does not exist"));
      return;
    }

    const { channel, default_locale } = tplRes.rows[0];

    const trRes = await pool.query(
      `SELECT locale, subject, title, body, required_variables
       FROM notification_template_translations
       WHERE template_key = $1 AND locale IN ($2, $3)`,
      [template_key, String(locale), String(default_locale)]
    );

    const exact = trRes.rows.find((r) => r.locale === String(locale));
    const fallback = trRes.rows.find((r) => r.locale === String(default_locale));
    const chosen = exact || fallback;

    if (!chosen) {
      res.status(404).json(errEnvelope("Translation not found", "No translation available for template"));
      return;
    }

    res.status(200).json(
      okEnvelope(
        {
          template_key,
          channel,
          requested_locale: String(locale),
          resolved_locale: chosen.locale,
          fallback_used: !exact,
          subject: interpolate(chosen.subject, variables),
          title: interpolate(chosen.title, variables),
          body: interpolate(chosen.body, variables),
        },
        "Template rendered"
      )
    );
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    res.status(500).json(errEnvelope(reason, "Failed to render template"));
  }
});
