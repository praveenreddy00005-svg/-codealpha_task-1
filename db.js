const fs = require('fs');
const path = require('path');

let db = null;
let useJsonFallback = false;
let jsonDbPath = path.join(__dirname, 'database.json');
let sqliteDbPath = path.join(__dirname, 'database.db');

// Check if we can load sqlite3
try {
  const sqlite3 = require('sqlite3').verbose();
  
  db = new sqlite3.Database(sqliteDbPath, (err) => {
    if (err) {
      console.error('Failed to open SQLite database, falling back to JSON storage:', err.message);
      setupJsonFallback();
    } else {
      console.log('Connected to the SQLite database.');
      initializeSqliteDb();
    }
  });
} catch (err) {
  console.warn('SQLite3 native module failed to load. Falling back to JSON database file:', err.message);
  setupJsonFallback();
}

function initializeSqliteDb() {
  db.run(`
    CREATE TABLE IF NOT EXISTS urls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      short_code TEXT UNIQUE NOT NULL,
      original_url TEXT NOT NULL,
      clicks INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `, (err) => {
    if (err) {
      console.error('Error creating sqlite table:', err.message);
      setupJsonFallback();
    }
  });
}

function setupJsonFallback() {
  useJsonFallback = true;
  if (!fs.existsSync(jsonDbPath)) {
    fs.writeFileSync(jsonDbPath, JSON.stringify([], null, 2));
  }
  console.log('JSON database fallback initialized at:', jsonDbPath);
}

// Database helper operations
const dbOperations = {
  // Save mapping
  saveUrl: (shortCode, originalUrl) => {
    return new Promise((resolve, reject) => {
      if (useJsonFallback) {
        try {
          const data = JSON.parse(fs.readFileSync(jsonDbPath, 'utf8'));
          // Check uniqueness
          if (data.find(item => item.short_code === shortCode)) {
            return reject(new Error('Short code already exists'));
          }
          const record = {
            id: Date.now(),
            short_code: shortCode,
            original_url: originalUrl,
            clicks: 0,
            created_at: new Date().toISOString()
          };
          data.push(record);
          fs.writeFileSync(jsonDbPath, JSON.stringify(data, null, 2));
          resolve(record);
        } catch (err) {
          reject(err);
        }
      } else {
        const query = `INSERT INTO urls (short_code, original_url) VALUES (?, ?)`;
        db.run(query, [shortCode, originalUrl], function(err) {
          if (err) {
            if (err.message.includes('UNIQUE')) {
              reject(new Error('Short code already exists'));
            } else {
              reject(err);
            }
          } else {
            resolve({
              id: this.lastID,
              short_code: shortCode,
              original_url: originalUrl,
              clicks: 0,
              created_at: new Date().toISOString()
            });
          }
        });
      }
    });
  },

  // Get original URL by short code and increment click count
  getUrlAndIncrementClicks: (shortCode) => {
    return new Promise((resolve, reject) => {
      if (useJsonFallback) {
        try {
          const data = JSON.parse(fs.readFileSync(jsonDbPath, 'utf8'));
          const idx = data.findIndex(item => item.short_code === shortCode);
          if (idx === -1) {
            return resolve(null);
          }
          data[idx].clicks += 1;
          fs.writeFileSync(jsonDbPath, JSON.stringify(data, null, 2));
          resolve(data[idx]);
        } catch (err) {
          reject(err);
        }
      } else {
        // First fetch to check existence
        const selectQuery = `SELECT * FROM urls WHERE short_code = ?`;
        db.get(selectQuery, [shortCode], (err, row) => {
          if (err) {
            return reject(err);
          }
          if (!row) {
            return resolve(null);
          }
          
          // Increment clicks async
          const updateQuery = `UPDATE urls SET clicks = clicks + 1 WHERE short_code = ?`;
          db.run(updateQuery, [shortCode], (updateErr) => {
            if (updateErr) console.error('Error updating clicks:', updateErr);
          });
          
          row.clicks += 1; // return incremented value
          resolve(row);
        });
      }
    });
  },

  // Check if a short code exists
  isCodeTaken: (shortCode) => {
    return new Promise((resolve, reject) => {
      if (useJsonFallback) {
        try {
          const data = JSON.parse(fs.readFileSync(jsonDbPath, 'utf8'));
          const exists = data.some(item => item.short_code === shortCode);
          resolve(exists);
        } catch (err) {
          reject(err);
        }
      } else {
        const query = `SELECT 1 FROM urls WHERE short_code = ?`;
        db.get(query, [shortCode], (err, row) => {
          if (err) reject(err);
          else resolve(!!row);
        });
      }
    });
  },

  // Get all URLs ordered by creation time desc
  getAllUrls: () => {
    return new Promise((resolve, reject) => {
      if (useJsonFallback) {
        try {
          const data = JSON.parse(fs.readFileSync(jsonDbPath, 'utf8'));
          // Return sorted descending by date or id
          const sorted = [...data].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
          resolve(sorted);
        } catch (err) {
          reject(err);
        }
      } else {
        const query = `SELECT * FROM urls ORDER BY created_at DESC`;
        db.all(query, [], (err, rows) => {
          if (err) reject(err);
          else resolve(rows);
        });
      }
    });
  }
};

module.exports = dbOperations;
