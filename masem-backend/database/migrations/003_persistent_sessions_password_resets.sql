ALTER TABLE operator_sessions
    ALTER COLUMN expires_at DROP NOT NULL;

UPDATE operator_sessions
SET expires_at = NULL;

CREATE TABLE IF NOT EXISTS operator_password_resets (
    token_hash CHAR(64) PRIMARY KEY,
    operator_id BIGINT NOT NULL REFERENCES operator_accounts (id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS operator_password_resets_expiry_idx
    ON operator_password_resets (expires_at);
