import { getDb } from '../db/database';

export interface AuthTokens {
  access: string;
  refresh: string;
}

const ensureAuthTable = (): void => {
  const db = getDb();
  db.executeSync(`
    CREATE TABLE IF NOT EXISTS auth_tokens (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      access_token TEXT NOT NULL,
      refresh_token TEXT NOT NULL,
      username TEXT NOT NULL DEFAULT ''
    );
  `);
};

export const authStorage = {
  getTokens(): AuthTokens | null {
    ensureAuthTable();
    const db = getDb();
    const res = db.executeSync(
      'SELECT access_token, refresh_token FROM auth_tokens WHERE id = 1 LIMIT 1;'
    );
    const row = res.rows?.[0];
    if (!row) return null;

    return {
      access: String(row.access_token),
      refresh: String(row.refresh_token),
    };
  },

  getUsername(): string | null {
    ensureAuthTable();
    const db = getDb();
    const res = db.executeSync('SELECT username FROM auth_tokens WHERE id = 1 LIMIT 1;');
    const row = res.rows?.[0];
    return row ? String(row.username) : null;
  },

  saveTokens(tokens: AuthTokens, username?: string): void {
    ensureAuthTable();
    const db = getDb();
    const resolvedUsername = username ?? authStorage.getUsername() ?? '';

    db.executeSync(
      `INSERT INTO auth_tokens (id, access_token, refresh_token, username)
       VALUES (1, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         access_token = excluded.access_token,
         refresh_token = excluded.refresh_token,
         username = excluded.username;`,
      [tokens.access, tokens.refresh, resolvedUsername]
    );
  },

  clear(): void {
    ensureAuthTable();
    const db = getDb();
    db.executeSync('DELETE FROM auth_tokens;');
  },
};
