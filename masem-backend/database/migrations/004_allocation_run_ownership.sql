ALTER TABLE allocation_runs
    ADD COLUMN IF NOT EXISTS operator_id BIGINT REFERENCES operator_accounts (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS allocation_runs_operator_time_idx
    ON allocation_runs (operator_id, created_at DESC);
