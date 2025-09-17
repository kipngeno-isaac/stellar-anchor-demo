/**
 * src/db.js
 *
 * Tiny wrapper over better-sqlite3 to provide an async `pool.query(sql, params)` API
 * that resembles mysql2's `pool.query`. This keeps the rest of the app familiar
 * while avoiding the need for a DB server during the MVP.
 */

const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = path.resolve(__dirname, '..', 'data', 'db.sqlite');
const db = new Database(DB_PATH);

// Ensure the data directory exists
const fs = require('fs');
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

// Create wallets table if it doesn't exist
db.prepare(
  `CREATE TABLE IF NOT EXISTS wallets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    publicKey TEXT UNIQUE,
    secretKey TEXT
  )`
).run();

// Our mini "pool" with a query function returning a Promise
const pool = {
  query: (sql, params = []) => {
    return new Promise((resolve, reject) => {
      try {
        const stmt = db.prepare(sql);
        const isSelect = /^\s*select/i.test(sql);
        if (isSelect) {
          const rows = stmt.all(params);
          resolve([rows]);
        } else {
          const info = stmt.run(params);
          resolve([{ insertId: info.lastInsertRowid, changes: info.changes }]);
        }
      } catch (err) {
        reject(err);
      }
    });
  },
};

async function checkDbConnectionAndMigrate() {
  // No-op for now — database and table are created above — but kept for compatibility
  return Promise.resolve();
}

module.exports = { pool, checkDbConnectionAndMigrate };
