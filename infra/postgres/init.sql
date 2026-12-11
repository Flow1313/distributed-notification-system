CREATE TABLE IF NOT EXISTS users (
  user_id VARCHAR(64) PRIMARY KEY,
  full_name VARCHAR(160) NOT NULL,
  email VARCHAR(255) UNIQUE,
  push_token VARCHAR(512),
  push_platform VARCHAR(16) CHECK (push_platform IN ('ios', 'android', 'web')),
  preferred_locale VARCHAR(16) NOT NULL DEFAULT 'en',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_notification_preferences (
  user_id VARCHAR(64) PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  push_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  quiet_hours_start VARCHAR(5),
  quiet_hours_end VARCHAR(5),
  timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_templates (
  template_id VARCHAR(64) PRIMARY KEY,
  template_key VARCHAR(100) UNIQUE NOT NULL,
  channel VARCHAR(16) NOT NULL CHECK (channel IN ('email', 'push')),
  default_locale VARCHAR(16) NOT NULL DEFAULT 'en',
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_template_translations (
  id BIGSERIAL PRIMARY KEY,
  template_key VARCHAR(100) NOT NULL REFERENCES notification_templates(template_key) ON DELETE CASCADE,
  locale VARCHAR(16) NOT NULL,
  subject VARCHAR(255),
  title VARCHAR(255),
  body TEXT NOT NULL,
  required_variables JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (template_key, locale)
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_template_translations_key_locale
  ON notification_template_translations(template_key, locale);

-- Seed starter templates with multi-language translations
INSERT INTO notification_templates (template_id, template_key, channel, default_locale, description)
VALUES
  ('tpl_welcome_email', 'welcome_email', 'email', 'en', 'Onboarding welcome email'),
  ('tpl_password_reset', 'password_reset', 'email', 'en', 'Password reset code email'),
  ('tpl_welcome_push', 'welcome_push', 'push', 'en', 'Onboarding welcome push notification')
ON CONFLICT (template_key) DO NOTHING;

INSERT INTO notification_template_translations
  (template_key, locale, subject, title, body, required_variables)
VALUES
  ('welcome_email', 'en', 'Welcome, {{name}}!', NULL, 'Hi {{name}}, your account ({{user_id}}) is ready.', '["name"]'::jsonb),
  ('welcome_email', 'fr', 'Bienvenue, {{name}} !', NULL, 'Bonjour {{name}}, votre compte ({{user_id}}) est pret.', '["name"]'::jsonb),
  ('password_reset', 'en', 'Reset your password', NULL, 'Hi {{name}}, use code {{code}} to reset your password.', '["name", "code"]'::jsonb),
  ('password_reset', 'fr', 'Reinitialisez votre mot de passe', NULL, 'Bonjour {{name}}, utilisez le code {{code}} pour reinitialiser votre mot de passe.', '["name", "code"]'::jsonb),
  ('welcome_push', 'en', NULL, 'Welcome, {{name}}!', 'Your push notifications are active for {{name}}.', '["name"]'::jsonb),
  ('welcome_push', 'fr', NULL, 'Bienvenue, {{name}} !', 'Vos notifications push sont actives pour {{name}}.', '["name"]'::jsonb)
ON CONFLICT (template_key, locale) DO NOTHING;
