const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const usePostgres = Boolean(process.env.DATABASE_URL);

let sqliteDb = null;
let pgPool = null;

if (usePostgres) {
  const { Pool } = require('pg');
  pgPool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false }
  });
  console.log('Database mode: PostgreSQL');
} else {
  const sqlite3 = require('sqlite3').verbose();
  sqliteDb = new sqlite3.Database(path.join(__dirname, 'trix_complex.db'));
  console.log('Database mode: SQLite');
}

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function toPgSql(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

async function run(sql, params = []) {
  if (usePostgres) {
    const result = await pgPool.query(toPgSql(sql), params);
    return { changes: result.rowCount };
  }

  return new Promise((resolve, reject) => {
    sqliteDb.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ id: this.lastID, changes: this.changes });
    });
  });
}

async function insertAndGetId(sql, params = []) {
  if (usePostgres) {
    const result = await pgPool.query(`${toPgSql(sql)} RETURNING id`, params);
    return { id: result.rows[0].id, changes: result.rowCount };
  }
  return run(sql, params);
}

async function all(sql, params = []) {
  if (usePostgres) {
    const result = await pgPool.query(toPgSql(sql), params);
    return result.rows;
  }

  return new Promise((resolve, reject) => {
    sqliteDb.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

async function get(sql, params = []) {
  if (usePostgres) {
    const result = await pgPool.query(toPgSql(sql), params);
    return result.rows[0];
  }

  return new Promise((resolve, reject) => {
    sqliteDb.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

async function initDb() {
  if (usePostgres) {
    await run(`CREATE TABLE IF NOT EXISTS players (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL UNIQUE
    )`);

    await run(`CREATE TABLE IF NOT EXISTS games (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);

    await run(`CREATE TABLE IF NOT EXISTS game_players (
      game_id INTEGER NOT NULL,
      player_id INTEGER NOT NULL,
      seat_order INTEGER NOT NULL,
      PRIMARY KEY (game_id, player_id),
      FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE,
      FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
    )`);

    await run(`CREATE TABLE IF NOT EXISTS rounds (
      id SERIAL PRIMARY KEY,
      game_id INTEGER NOT NULL,
      kingdom INTEGER NOT NULL,
      contract TEXT NOT NULL,
      details TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
    )`);

    await run(`CREATE TABLE IF NOT EXISTS scores (
      id SERIAL PRIMARY KEY,
      round_id INTEGER NOT NULL,
      player_id INTEGER NOT NULL,
      score INTEGER NOT NULL,
      details TEXT,
      FOREIGN KEY (round_id) REFERENCES rounds(id) ON DELETE CASCADE,
      FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
    )`);
    return;
  }

  await run(`CREATE TABLE IF NOT EXISTS players (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE
  )`);

  await run(`CREATE TABLE IF NOT EXISTS games (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);

  await run(`CREATE TABLE IF NOT EXISTS game_players (
    game_id INTEGER NOT NULL,
    player_id INTEGER NOT NULL,
    seat_order INTEGER NOT NULL,
    PRIMARY KEY (game_id, player_id),
    FOREIGN KEY (game_id) REFERENCES games(id),
    FOREIGN KEY (player_id) REFERENCES players(id)
  )`);

  await run(`CREATE TABLE IF NOT EXISTS rounds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id INTEGER NOT NULL,
    kingdom INTEGER NOT NULL,
    contract TEXT NOT NULL,
    details TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (game_id) REFERENCES games(id)
  )`);

  await run(`CREATE TABLE IF NOT EXISTS scores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    round_id INTEGER NOT NULL,
    player_id INTEGER NOT NULL,
    score INTEGER NOT NULL,
    details TEXT,
    FOREIGN KEY (round_id) REFERENCES rounds(id),
    FOREIGN KEY (player_id) REFERENCES players(id)
  )`);
}

async function getOrCreatePlayer(name) {
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('Player name is required');

  const existing = await get('SELECT * FROM players WHERE lower(name) = lower(?)', [cleanName]);
  if (existing) return existing;

  const result = await insertAndGetId('INSERT INTO players (name) VALUES (?)', [cleanName]);
  return { id: result.id, name: cleanName };
}

function parseDetails(value) {
  if (!value) return null;
  if (typeof value === 'object') return value;
  return JSON.parse(value);
}

app.get('/api/players', async (req, res) => {
  try {
    const players = await all('SELECT * FROM players ORDER BY name');
    res.json(players);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/games', async (req, res) => {
  try {
    const games = await all(`
      SELECT g.id, g.title, g.created_at,
             COUNT(DISTINCT r.id) AS rounds_count
      FROM games g
      LEFT JOIN rounds r ON r.game_id = g.id
      GROUP BY g.id
      ORDER BY g.id DESC
    `);
    res.json(games);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/games', async (req, res) => {
  try {
    const title = String(req.body.title || 'Trix Complex Game').trim();
    const playersInput = req.body.players || [];

    if (!Array.isArray(playersInput) || playersInput.length !== 4) {
      return res.status(400).json({ error: 'You must enter exactly 4 players.' });
    }

    const cleaned = playersInput.map(p => String(p || '').trim());
    if (cleaned.some(p => !p)) {
      return res.status(400).json({ error: 'All player names are required.' });
    }

    const lowerSet = new Set(cleaned.map(p => p.toLowerCase()));
    if (lowerSet.size !== 4) {
      return res.status(400).json({ error: 'Player names must be different.' });
    }

    const gameResult = await insertAndGetId('INSERT INTO games (title) VALUES (?)', [title]);
    const gameId = gameResult.id;

    for (let i = 0; i < cleaned.length; i++) {
      const player = await getOrCreatePlayer(cleaned[i]);
      await run('INSERT INTO game_players (game_id, player_id, seat_order) VALUES (?, ?, ?)', [gameId, player.id, i + 1]);
    }

    res.status(201).json({ id: gameId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/games/:id', async (req, res) => {
  try {
    const gameId = Number(req.params.id);
    const game = await get('SELECT * FROM games WHERE id = ?', [gameId]);
    if (!game) return res.status(404).json({ error: 'Game not found.' });

    const players = await all(`
      SELECT p.id, p.name, gp.seat_order,
             COALESCE(SUM(s.score), 0) AS total_score
      FROM game_players gp
      JOIN players p ON p.id = gp.player_id
      LEFT JOIN rounds r ON r.game_id = gp.game_id
      LEFT JOIN scores s ON s.round_id = r.id AND s.player_id = p.id
      WHERE gp.game_id = ?
      GROUP BY p.id, p.name, gp.seat_order
      ORDER BY gp.seat_order
    `, [gameId]);

    const rounds = await all(`
      SELECT r.id, r.kingdom, r.contract, r.details, r.created_at
      FROM rounds r
      WHERE r.game_id = ?
      ORDER BY r.id DESC
    `, [gameId]);

    const roundIds = rounds.map(r => r.id);
    let scores = [];
    if (roundIds.length > 0) {
      const placeholders = roundIds.map(() => '?').join(',');
      scores = await all(`
        SELECT s.round_id, s.player_id, p.name AS player_name, s.score, s.details
        FROM scores s
        JOIN players p ON p.id = s.player_id
        WHERE s.round_id IN (${placeholders})
        ORDER BY s.round_id DESC, p.name
      `, roundIds);
    }

    const roundsWithScores = rounds.map(round => ({
      ...round,
      details: parseDetails(round.details),
      scores: scores
        .filter(s => Number(s.round_id) === Number(round.id))
        .map(s => ({
          player_id: s.player_id,
          player_name: s.player_name,
          score: Number(s.score),
          details: parseDetails(s.details)
        }))
    }));

    res.json({
      game,
      players: players.map(p => ({ ...p, total_score: Number(p.total_score) })),
      rounds: roundsWithScores
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/games/:id/rounds', async (req, res) => {
  try {
    const gameId = Number(req.params.id);
    const kingdom = Number(req.body.kingdom);
    const contract = String(req.body.contract || '').trim();
    const scores = req.body.scores || [];
    const details = req.body.details || {};

    const game = await get('SELECT * FROM games WHERE id = ?', [gameId]);
    if (!game) return res.status(404).json({ error: 'Game not found.' });

    if (![1, 2, 3, 4].includes(kingdom)) {
      return res.status(400).json({ error: 'Kingdom must be 1, 2, 3, or 4.' });
    }

    if (!['trex', 'complex'].includes(contract)) {
      return res.status(400).json({ error: 'Contract must be trex or complex.' });
    }

    const gamePlayers = await all('SELECT player_id FROM game_players WHERE game_id = ?', [gameId]);
    const validPlayerIds = new Set(gamePlayers.map(p => Number(p.player_id)));

    if (!Array.isArray(scores) || scores.length !== 4) {
      return res.status(400).json({ error: 'Scores must contain exactly 4 players.' });
    }

    const scorePlayerIds = new Set(scores.map(s => Number(s.player_id)));
    if (scorePlayerIds.size !== 4 || [...scorePlayerIds].some(id => !validPlayerIds.has(id))) {
      return res.status(400).json({ error: 'Scores must match the 4 players in this game.' });
    }

    const roundResult = await insertAndGetId(
      'INSERT INTO rounds (game_id, kingdom, contract, details) VALUES (?, ?, ?, ?)',
      [gameId, kingdom, contract, JSON.stringify(details)]
    );

    for (const item of scores) {
      await run(
        'INSERT INTO scores (round_id, player_id, score, details) VALUES (?, ?, ?, ?)',
        [roundResult.id, Number(item.player_id), Number(item.score), JSON.stringify(item.details || {})]
      );
    }

    res.status(201).json({ id: roundResult.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/games/:id', async (req, res) => {
  try {
    const gameId = Number(req.params.id);
    const rounds = await all('SELECT id FROM rounds WHERE game_id = ?', [gameId]);
    for (const round of rounds) {
      await run('DELETE FROM scores WHERE round_id = ?', [round.id]);
    }
    await run('DELETE FROM rounds WHERE game_id = ?', [gameId]);
    await run('DELETE FROM game_players WHERE game_id = ?', [gameId]);
    await run('DELETE FROM games WHERE id = ?', [gameId]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

initDb().then(() => {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Trix Complex Scorer is running on port ${PORT}`);
    console.log(`Open locally: http://localhost:${PORT}`);
  });
}).catch(err => {
  console.error('Failed to start app:', err);
  process.exit(1);
});
