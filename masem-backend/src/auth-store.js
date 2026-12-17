export function createAuthStore(pool) {
  return {
    async findUserByEmail(email) {
      const { rows } = await pool.query(
        "SELECT id, display_name, email, password_hash FROM operator_accounts WHERE email = $1",
        [email],
      );
      return rows[0] ?? null;
    },

    async createUser({ name, email, passwordHash }) {
      const { rows } = await pool.query(
        `INSERT INTO operator_accounts (display_name, email, password_hash)
         VALUES ($1, $2, $3)
         ON CONFLICT (email) DO NOTHING
         RETURNING id, display_name, email, password_hash`,
        [name, email, passwordHash],
      );
      return rows[0] ?? null;
    },

    async createSession(tokenHash, operatorId, expiresAt) {
      await pool.query("DELETE FROM operator_sessions WHERE expires_at IS NOT NULL AND expires_at <= now()");
      await pool.query(
        "INSERT INTO operator_sessions (token_hash, operator_id, expires_at) VALUES ($1, $2, $3)",
        [tokenHash, operatorId, expiresAt],
      );
    },

    async findSessionUser(tokenHash) {
      const { rows } = await pool.query(
        `SELECT account.id, account.display_name, account.email
         FROM operator_sessions AS session
         JOIN operator_accounts AS account ON account.id = session.operator_id
         WHERE session.token_hash = $1
           AND (session.expires_at IS NULL OR session.expires_at > now())`,
        [tokenHash],
      );
      return rows[0] ?? null;
    },

    async createPasswordReset(tokenHash, operatorId, expiresAt) {
      await pool.query("DELETE FROM operator_password_resets WHERE expires_at <= now()");
      await pool.query(
        `INSERT INTO operator_password_resets (token_hash, operator_id, expires_at)
         VALUES ($1, $2, $3)`,
        [tokenHash, operatorId, expiresAt],
      );
    },

    async deletePasswordReset(tokenHash) {
      await pool.query("DELETE FROM operator_password_resets WHERE token_hash = $1", [tokenHash]);
    },

    async resetPassword(tokenHash, passwordHash) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const reset = await client.query(
          `SELECT operator_id
           FROM operator_password_resets
           WHERE token_hash = $1 AND expires_at > now()
           FOR UPDATE`,
          [tokenHash],
        );
        if (reset.rowCount === 0) {
          await client.query("ROLLBACK");
          return false;
        }

        const operatorId = reset.rows[0].operator_id;
        await client.query(
          "UPDATE operator_accounts SET password_hash = $1 WHERE id = $2",
          [passwordHash, operatorId],
        );
        await client.query("DELETE FROM operator_sessions WHERE operator_id = $1", [operatorId]);
        await client.query("DELETE FROM operator_password_resets WHERE operator_id = $1", [operatorId]);
        await client.query("COMMIT");
        return true;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },

    async deleteSession(tokenHash) {
      await pool.query("DELETE FROM operator_sessions WHERE token_hash = $1", [tokenHash]);
    },

    async healthCheck() {
      await pool.query("SELECT 1");
    },
  };
}
