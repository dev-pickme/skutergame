import pg from 'pg'

const { Pool } = pg

function normalizeConnectionString(raw) {
  const trimmed = typeof raw === 'string' ? raw.trim() : ''
  if (!trimmed) return ''
  try {
    const u = new URL(trimmed)
    if (['require', 'prefer', 'verify-ca'].includes(u.searchParams.get('sslmode'))) {
      u.searchParams.set('sslmode', 'verify-full')
    }
    return u.toString()
  } catch {
    return trimmed
  }
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS players (
  player_id TEXT PRIMARY KEY,
  username TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL,
  avatar_color TEXT NOT NULL DEFAULT '#37BD6B',
  rider_number INT NOT NULL DEFAULT 7,
  is_cpu BOOLEAN NOT NULL DEFAULT FALSE,
  races_count INT NOT NULL DEFAULT 0,
  wins_count INT NOT NULL DEFAULT 0,
  podiums_count INT NOT NULL DEFAULT 0,
  current_streak INT NOT NULL DEFAULT 0,
  best_streak INT NOT NULL DEFAULT 0,
  best_rank INT,
  best_finish_sec DOUBLE PRECISION,
  crashes_count INT NOT NULL DEFAULT 0,
  total_gifts_count INT NOT NULL DEFAULT 0,
  total_coins BIGINT NOT NULL DEFAULT 0,
  total_comments INT NOT NULL DEFAULT 0,
  last_gift_key TEXT,
  last_gift_at TIMESTAMPTZ,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS races (
  id BIGSERIAL PRIMARY KEY,
  session_id TEXT NOT NULL,
  round_no INT NOT NULL,
  arena_id TEXT NOT NULL,
  arena_name TEXT NOT NULL,
  laps INT NOT NULL,
  total_distance_m INT NOT NULL,
  player_count INT NOT NULL,
  winner_id TEXT REFERENCES players(player_id) ON DELETE SET NULL,
  winner_name TEXT,
  winner_number INT,
  winner_color TEXT,
  winner_finish_sec DOUBLE PRECISION,
  runner_up_name TEXT,
  runner_up_number INT,
  runner_up_color TEXT,
  gap_ms INT,
  winner_streak INT NOT NULL DEFAULT 1,
  is_photo_finish BOOLEAN NOT NULL DEFAULT FALSE,
  weather TEXT NOT NULL DEFAULT 'Cerah',
  time_of_day TEXT NOT NULL DEFAULT 'Senja',
  finished_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, round_no)
);

CREATE TABLE IF NOT EXISTS race_results (
  id BIGSERIAL PRIMARY KEY,
  race_id BIGINT NOT NULL REFERENCES races(id) ON DELETE CASCADE,
  player_id TEXT REFERENCES players(player_id) ON DELETE SET NULL,
  player_name TEXT NOT NULL,
  rider_number INT NOT NULL,
  avatar_color TEXT NOT NULL,
  is_cpu BOOLEAN NOT NULL DEFAULT FALSE,
  rank_pos INT NOT NULL,
  finish_sec DOUBLE PRECISION,
  gap_ms INT,
  distance_m DOUBLE PRECISION NOT NULL DEFAULT 0,
  crashes INT NOT NULL DEFAULT 0,
  top_speed_kmh INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (race_id, rank_pos)
);

CREATE TABLE IF NOT EXISTS gift_history (
  id BIGSERIAL PRIMARY KEY,
  event_id TEXT UNIQUE,
  session_id TEXT,
  round_no INT,
  phase TEXT,
  arena_id TEXT,
  player_id TEXT NOT NULL REFERENCES players(player_id) ON DELETE CASCADE,
  username TEXT NOT NULL DEFAULT '',
  player_name TEXT NOT NULL,
  gift_key TEXT NOT NULL,
  gift_label TEXT NOT NULL,
  coins_each INT NOT NULL DEFAULT 0,
  count INT NOT NULL DEFAULT 1,
  total_coins BIGINT NOT NULL DEFAULT 0,
  nos_seconds INT NOT NULL DEFAULT 0,
  nos_cap_kmh INT NOT NULL DEFAULT 0,
  streak_id TEXT,
  source TEXT NOT NULL DEFAULT 'sim',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS race_events (
  id BIGSERIAL PRIMARY KEY,
  event_id TEXT,
  session_id TEXT,
  round_no INT,
  arena_id TEXT,
  event_type TEXT NOT NULL,
  player_id TEXT,
  player_name TEXT,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hall_of_fame_state (
  key TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_players_wins ON players (wins_count DESC, best_streak DESC, best_finish_sec ASC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_players_coins ON players (total_coins DESC, total_gifts_count DESC);
CREATE INDEX IF NOT EXISTS idx_races_finished_at ON races (finished_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_race_results_player ON race_results (player_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gift_history_created ON gift_history (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_gift_history_player ON gift_history (player_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_race_events_created ON race_events (created_at DESC, id DESC);
`

export function createDatabase(connectionString) {
  const conn = normalizeConnectionString(connectionString)
  if (!conn) return null

  const pool = new Pool({
    connectionString: conn,
    max: 6,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 12000,
  })
  pool.on('error', (err) => {
    console.warn('[db] Pool background error:', err.message)
  })

  let ready = false
  let lastError = null
  let writeQueue = Promise.resolve()

  const ensureSchema = async () => {
    if (ready) return
    await pool.query(SCHEMA_SQL)
    ready = true
  }

  const enqueue = (taskName, fn) => {
    writeQueue = writeQueue
      .then(async () => {
        await ensureSchema()
        await fn()
        lastError = null
      })
      .catch((err) => {
        lastError = err.message
        console.warn(`[db] ${taskName} gagal:`, err.message)
      })
    return writeQueue
  }

  async function upsertPlayerClient(client, p) {
    if (!p || !p.id) return
    await client.query(
      `INSERT INTO players (player_id, username, display_name, avatar_color, rider_number, is_cpu, first_seen_at, last_seen_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
       ON CONFLICT (player_id) DO UPDATE SET
         username = CASE WHEN EXCLUDED.username <> '' THEN EXCLUDED.username ELSE players.username END,
         display_name = CASE WHEN EXCLUDED.display_name <> '' THEN EXCLUDED.display_name ELSE players.display_name END,
         avatar_color = COALESCE(EXCLUDED.avatar_color, players.avatar_color),
         rider_number = COALESCE(EXCLUDED.rider_number, players.rider_number),
         is_cpu = players.is_cpu AND EXCLUDED.is_cpu,
         last_seen_at = NOW()`,
      [
        String(p.id),
        String(p.username || '').slice(0, 64),
        String(p.name || p.id).slice(0, 64),
        String(p.color || '#37BD6B').slice(0, 16),
        Number(p.number) || 7,
        Boolean(p.cpu),
      ],
    )
  }

  return {
    get enabled() {
      return true
    },
    get status() {
      return { enabled: true, ready, lastError }
    },
    async init() {
      await ensureSchema()
      return true
    },
    async loadHallOfFame() {
      try {
        await ensureSchema()
        const res = await pool.query(`SELECT payload FROM hall_of_fame_state WHERE key = 'global'`)
        return res.rows[0]?.payload || null
      } catch (err) {
        lastError = err.message
        return null
      }
    },
    saveHallOfFame(data) {
      return enqueue('saveHallOfFame', async () => {
        if (!data) {
          await pool.query(`DELETE FROM hall_of_fame_state WHERE key = 'global'`)
          return
        }
        await pool.query(
          `INSERT INTO hall_of_fame_state (key, payload, updated_at)
           VALUES ('global', $1::jsonb, NOW())
           ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()`,
          [JSON.stringify(data)],
        )
      })
    },
    clearAll() {
      return enqueue('clearAll', async () => {
        await pool.query(`TRUNCATE gift_history, race_results, races, race_events, hall_of_fame_state, players RESTART IDENTITY`)
      })
    },
    recordPlayer(p, { isComment = false } = {}) {
      return enqueue('recordPlayer', async () => {
        await upsertPlayerClient(pool, p)
        if (isComment) {
          await pool.query(`UPDATE players SET total_comments = total_comments + 1, last_seen_at = NOW() WHERE player_id = $1`, [
            String(p.id),
          ])
        }
      })
    },
    recordGift(entry) {
      return enqueue('recordGift', async () => {
        const client = await pool.connect()
        try {
          await client.query('BEGIN')
          await upsertPlayerClient(client, entry.player)
          const totalCoins = BigInt(entry.coinsEach || 0) * BigInt(entry.count || 1)
          const ins = await client.query(
            `INSERT INTO gift_history (
               event_id, session_id, round_no, phase, arena_id, player_id, username, player_name,
               gift_key, gift_label, coins_each, count, total_coins, nos_seconds, nos_cap_kmh, streak_id, source
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
             ON CONFLICT (event_id) DO NOTHING
             RETURNING id`,
            [
              entry.eventId ? String(entry.eventId) : null,
              entry.sessionId ? String(entry.sessionId) : null,
              Number.isFinite(entry.round) ? entry.round : null,
              entry.phase || null,
              entry.arenaId || null,
              String(entry.player.id),
              String(entry.player.username || ''),
              String(entry.player.name || entry.player.id),
              String(entry.giftKey || 'Rose'),
              String(entry.giftLabel || entry.giftKey || 'Rose'),
              Number(entry.coinsEach) || 0,
              Number(entry.count) || 1,
              totalCoins.toString(),
              Number(entry.nosSeconds) || 0,
              Number(entry.nosCapKmh) || 0,
              entry.streakId ? String(entry.streakId) : null,
              String(entry.source || 'sim'),
            ],
          )
          if (ins.rowCount > 0) {
            await client.query(
              `UPDATE players
               SET total_gifts_count = total_gifts_count + $2,
                   total_coins = total_coins + $3,
                   last_gift_key = $4,
                   last_gift_at = NOW(),
                   last_seen_at = NOW()
               WHERE player_id = $1`,
              [String(entry.player.id), Number(entry.count) || 1, totalCoins.toString(), String(entry.giftKey || 'Rose')],
            )
          }
          await client.query('COMMIT')
        } catch (err) {
          await client.query('ROLLBACK')
          throw err
        } finally {
          client.release()
        }
      })
    },
    recordEvent(ev) {
      return enqueue('recordEvent', async () => {
        if (ev.player) await upsertPlayerClient(pool, ev.player)
        await pool.query(
          `INSERT INTO race_events (event_id, session_id, round_no, arena_id, event_type, player_id, player_name, detail)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
          [
            ev.eventId ? String(ev.eventId) : null,
            ev.sessionId ? String(ev.sessionId) : null,
            Number.isFinite(ev.round) ? ev.round : null,
            ev.arenaId || null,
            String(ev.type || 'info'),
            ev.player?.id ? String(ev.player.id) : null,
            ev.player?.name ? String(ev.player.name) : null,
            JSON.stringify(ev.detail || {}),
          ],
        )
      })
    },
    recordRaceComplete(summary) {
      return enqueue('recordRaceComplete', async () => {
        const client = await pool.connect()
        try {
          await client.query('BEGIN')
          for (const st of summary.standings) await upsertPlayerClient(client, st)
          if (summary.winner) await upsertPlayerClient(client, summary.winner)

          const raceRes = await client.query(
            `INSERT INTO races (
               session_id, round_no, arena_id, arena_name, laps, total_distance_m, player_count,
               winner_id, winner_name, winner_number, winner_color, winner_finish_sec,
               runner_up_name, runner_up_number, runner_up_color, gap_ms,
               winner_streak, is_photo_finish, weather, time_of_day
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
             ON CONFLICT (session_id, round_no) DO NOTHING
             RETURNING id`,
            [
              String(summary.sessionId),
              Number(summary.round) || 1,
              String(summary.arenaId || 'A'),
              String(summary.arenaName || 'Sirkuit Pelabuhan'),
              Number(summary.laps) || 3,
              Number(summary.totalDistance) || 550,
              Number(summary.playerCount) || summary.standings.length,
              summary.winner?.id ? String(summary.winner.id) : null,
              summary.winner?.name || null,
              summary.winner?.number ?? null,
              summary.winner?.color || null,
              summary.winner?.finish ?? null,
              summary.runnerUp?.name || null,
              summary.runnerUp?.number ?? null,
              summary.runnerUp?.color || null,
              summary.gapMs ?? null,
              Number(summary.streak) || 1,
              Boolean(summary.photoFinish),
              String(summary.weather || 'Cerah'),
              String(summary.timeOfDay || 'Senja'),
            ],
          )
          const raceId = raceRes.rows[0]?.id
          if (raceId) {
            for (const st of summary.standings) {
              const gapMs =
                st.finish != null && summary.winner?.finish != null
                  ? Math.max(0, Math.round((st.finish - summary.winner.finish) * 1000))
                  : null
              await client.query(
                `INSERT INTO race_results (
                   race_id, player_id, player_name, rider_number, avatar_color, is_cpu,
                   rank_pos, finish_sec, gap_ms, distance_m, crashes, top_speed_kmh
                 ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
                 ON CONFLICT (race_id, rank_pos) DO NOTHING`,
                [
                  raceId,
                  String(st.id),
                  String(st.name),
                  Number(st.number) || 7,
                  String(st.color || '#37BD6B'),
                  Boolean(st.cpu),
                  Number(st.rank) || 1,
                  st.finish ?? null,
                  gapMs,
                  Number(st.d) || 0,
                  Number(st.crashes) || 0,
                  Number(st.peakSpeedKmh) || 0,
                ],
              )
              if (st.finish != null) {
                const isWin = st.rank === 1
                const isPodium = st.rank <= 3
                await client.query(
                  `UPDATE players
                   SET races_count = races_count + 1,
                       wins_count = wins_count + $2,
                       podiums_count = podiums_count + $3,
                       current_streak = CASE WHEN $2 = 1 THEN current_streak + 1 ELSE 0 END,
                       best_streak = GREATEST(best_streak, CASE WHEN $2 = 1 THEN current_streak + 1 ELSE 0 END),
                       best_rank = COALESCE(LEAST(best_rank, $4), $4),
                       best_finish_sec = COALESCE(LEAST(best_finish_sec, $5), $5),
                       crashes_count = crashes_count + $6,
                       last_seen_at = NOW()
                   WHERE player_id = $1`,
                  [String(st.id), isWin ? 1 : 0, isPodium ? 1 : 0, Number(st.rank), st.finish, Number(st.crashes) || 0],
                )
              }
            }
          }
          await client.query('COMMIT')
        } catch (err) {
          await client.query('ROLLBACK')
          throw err
        } finally {
          client.release()
        }
      })
    },
    async getOverview() {
      await ensureSchema()
      const [totalsRes, winnersRes, giftsRes, playersRes, arenaRes, topGiftsRes, eventsRes] = await Promise.all([
        pool.query(`
          SELECT
            (SELECT COUNT(*)::int FROM players WHERE is_cpu = FALSE) AS human_players,
            (SELECT COUNT(*)::int FROM players) AS total_players,
            (SELECT COUNT(*)::int FROM races) AS total_races,
            (SELECT COALESCE(SUM(count), 0)::bigint FROM gift_history) AS total_gifts,
            (SELECT COALESCE(SUM(total_coins), 0)::bigint FROM gift_history) AS total_coins
        `),
        pool.query(`
          SELECT id, round_no, arena_id, arena_name, laps, player_count,
                 winner_id, winner_name, winner_number, winner_color, winner_finish_sec,
                 runner_up_name, runner_up_color, gap_ms, winner_streak, is_photo_finish,
                 weather, time_of_day, finished_at
          FROM races
          ORDER BY finished_at DESC, id DESC
          LIMIT 25
        `),
        pool.query(`
          SELECT id, round_no, arena_id, player_id, username, player_name,
                 gift_key, gift_label, coins_each, count, total_coins,
                 nos_seconds, nos_cap_kmh, source, created_at
          FROM gift_history
          ORDER BY created_at DESC, id DESC
          LIMIT 40
        `),
        pool.query(`
          SELECT player_id, username, display_name, avatar_color, rider_number, is_cpu,
                 races_count, wins_count, podiums_count, current_streak, best_streak,
                 best_rank, best_finish_sec, crashes_count, total_gifts_count, total_coins,
                 total_comments, last_gift_key, last_seen_at
          FROM players
          ORDER BY wins_count DESC, total_coins DESC, podiums_count DESC, races_count DESC, last_seen_at DESC
          LIMIT 60
        `),
        pool.query(`
          SELECT arena_id, arena_name, COUNT(*)::int AS races,
                 MIN(winner_finish_sec) AS best_time_sec
          FROM races
          GROUP BY arena_id, arena_name
          ORDER BY races DESC
        `),
        pool.query(`
          SELECT gift_key, MAX(gift_label) AS gift_label, MAX(coins_each)::int AS coins_each,
                 COALESCE(SUM(count), 0)::bigint AS sent_count,
                 COALESCE(SUM(total_coins), 0)::bigint AS sum_coins
          FROM gift_history
          GROUP BY gift_key
          ORDER BY sum_coins DESC, sent_count DESC
          LIMIT 15
        `),
        pool.query(`
          SELECT id, round_no, arena_id, event_type, player_id, player_name, detail, created_at
          FROM race_events
          ORDER BY created_at DESC, id DESC
          LIMIT 40
        `),
      ])
      return {
        status: this.status,
        totals: totalsRes.rows[0] || {},
        winners: winnersRes.rows,
        gifts: giftsRes.rows,
        players: playersRes.rows,
        arenas: arenaRes.rows,
        giftSummary: topGiftsRes.rows,
        events: eventsRes.rows,
      }
    },
    async getWinners(limit = 40) {
      await ensureSchema()
      const n = Math.min(200, Math.max(1, Number(limit) || 40))
      const res = await pool.query(
        `SELECT r.*, COALESCE(
           (SELECT json_agg(rr ORDER BY rr.rank_pos ASC) FROM race_results rr WHERE rr.race_id = r.id),
           '[]'::json
         ) AS standings
         FROM races r
         ORDER BY r.finished_at DESC, r.id DESC
         LIMIT $1`,
        [n],
      )
      return res.rows
    },
    async getGifts(limit = 80, playerId = null) {
      await ensureSchema()
      const n = Math.min(300, Math.max(1, Number(limit) || 80))
      if (playerId) {
        const res = await pool.query(
          `SELECT * FROM gift_history WHERE player_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2`,
          [String(playerId), n],
        )
        return res.rows
      }
      const res = await pool.query(`SELECT * FROM gift_history ORDER BY created_at DESC, id DESC LIMIT $1`, [n])
      return res.rows
    },
    async getPlayers(limit = 100) {
      await ensureSchema()
      const n = Math.min(300, Math.max(1, Number(limit) || 100))
      const res = await pool.query(
        `SELECT * FROM players
         ORDER BY wins_count DESC, total_coins DESC, podiums_count DESC, races_count DESC, last_seen_at DESC
         LIMIT $1`,
        [n],
      )
      return res.rows
    },
    async getPlayerDetail(playerId) {
      await ensureSchema()
      const id = String(playerId || '')
      const [pRes, racesRes, giftsRes, eventsRes] = await Promise.all([
        pool.query(`SELECT * FROM players WHERE player_id = $1`, [id]),
        pool.query(
          `SELECT rr.*, r.round_no, r.arena_id, r.arena_name, r.laps, r.player_count, r.finished_at
           FROM race_results rr
           JOIN races r ON r.id = rr.race_id
           WHERE rr.player_id = $1
           ORDER BY r.finished_at DESC, rr.id DESC
           LIMIT 30`,
          [id],
        ),
        pool.query(
          `SELECT * FROM gift_history WHERE player_id = $1 ORDER BY created_at DESC, id DESC LIMIT 40`,
          [id],
        ),
        pool.query(
          `SELECT * FROM race_events WHERE player_id = $1 ORDER BY created_at DESC, id DESC LIMIT 30`,
          [id],
        ),
      ])
      if (!pRes.rows[0]) return null
      return {
        player: pRes.rows[0],
        races: racesRes.rows,
        gifts: giftsRes.rows,
        events: eventsRes.rows,
      }
    },
    async getEvents(limit = 60) {
      await ensureSchema()
      const n = Math.min(300, Math.max(1, Number(limit) || 60))
      const res = await pool.query(`SELECT * FROM race_events ORDER BY created_at DESC, id DESC LIMIT $1`, [n])
      return res.rows
    },
    async flush() {
      await writeQueue
    },
    async close() {
      await writeQueue
      await pool.end()
    },
  }
}
