/**
 * Local snapshot script to fetch osu! Malaysia's all-time highest osu!standard PP plays
 * into `apps/frontend/public/data/pp-records.json` (useful for local testing or static fallback).
 *
 * For live auto-updating production tracking, deploy the Cloudflare Worker in `workers/pp-records/`.
 *
 * Usage:
 *   1. Set OSU_CLIENT_ID and OSU_CLIENT_SECRET in `.env` or environment.
 *   2. Run: `npm run fetch:pp-records`
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

try {
  require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });
} catch (_) {
  // Env vars may already be set in shell
}

const CLIENT_ID = process.env.OSU_CLIENT_ID;
const CLIENT_SECRET = process.env.OSU_CLIENT_SECRET;
const COUNTRY = (process.env.VOTING_COUNTRY || 'MY').toUpperCase();
const PLAYER_SCAN_LIMIT = Math.min(50, Math.max(5, parseInt(process.env.PP_SCAN_PLAYERS || '40', 10) || 40));
const TOP_PLAYS_LIMIT = Math.min(50, Math.max(1, parseInt(process.env.PP_TOP_LIMIT || '50', 10) || 50));
const OUTPUT_PATH = path.resolve(__dirname, '../apps/frontend/public/data/pp-records.json');

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error('Missing OSU_CLIENT_ID or OSU_CLIENT_SECRET in .env or environment.');
  process.exit(1);
}

function requestJson(method, urlString, headers, bodyObj) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlString);
    const body = bodyObj ? JSON.stringify(bodyObj) : null;
    const req = https.request(
      {
        hostname: url.hostname,
        path: url.pathname + url.search,
        method,
        headers: {
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}),
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            return reject(new Error(`HTTP ${res.statusCode} for ${urlString}: ${data.slice(0, 200)}`));
          }
          try {
            resolve(JSON.parse(data));
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const MOD_PRIORITY = {
  HD: 10,
  DT: 20,
  NC: 20,
  HT: 20,
  DC: 20,
  HR: 30,
  EZ: 30,
  FL: 40,
  SD: 80,
  PF: 85,
  NF: 90,
  SO: 95,
};

function extractMods(rawMods) {
  if (!Array.isArray(rawMods)) return [];
  return rawMods
    .map((m) => (typeof m === 'string' ? m : m && m.acronym ? m.acronym : ''))
    .filter((acronym) => acronym && acronym !== 'CL')
    .sort((a, b) => {
      const pa = MOD_PRIORITY[a.toUpperCase()] !== undefined ? MOD_PRIORITY[a.toUpperCase()] : 50;
      const pb = MOD_PRIORITY[b.toUpperCase()] !== undefined ? MOD_PRIORITY[b.toUpperCase()] : 50;
      return pa - pb;
    });
}

async function getAccessToken() {
  const res = await requestJson('POST', 'https://osu.ppy.sh/oauth/token', {}, {
    client_id: Number(CLIENT_ID),
    client_secret: CLIENT_SECRET,
    grant_type: 'client_credentials',
    scope: 'public',
  });
  return res.access_token;
}

async function main() {
  console.log(`Fetching top ${PLAYER_SCAN_LIMIT} ${COUNTRY} players from osu! API v2...`);
  const token = await getAccessToken();
  const authHeaders = {
    Authorization: `Bearer ${token}`,
    'x-api-version': '20220705',
  };

  const ranking = await requestJson(
    'GET',
    `https://osu.ppy.sh/api/v2/rankings/osu/performance?country=${encodeURIComponent(COUNTRY)}&cursor[page]=1`,
    authHeaders
  );

  const players = (ranking.ranking || [])
    .map((entry) => entry && entry.user)
    .filter((u) => u && u.id)
    .slice(0, PLAYER_SCAN_LIMIT);

  const allScores = [];

  for (let i = 0; i < players.length; i++) {
    const player = players[i];
    try {
      const scores = await requestJson(
        'GET',
        `https://osu.ppy.sh/api/v2/users/${player.id}/scores/best?mode=osu&limit=100`,
        authHeaders
      );

      for (const s of scores || []) {
        if (!s || typeof s.pp !== 'number' || s.pp <= 0) continue;

        const beatmap = s.beatmap || {};
        const beatmapset = s.beatmapset || {};
        const userObj = s.user || {};
        const userId = userObj.id || player.id;
        const username = userObj.username || player.username;
        const setId = beatmapset.id || beatmap.beatmapset_id || 0;
        const beatmapId = beatmap.id || 0;
        const covers = beatmapset.covers || {};

        const mapUrl =
          beatmap.url ||
          (setId && beatmapId
            ? `https://osu.ppy.sh/beatmapsets/${setId}#osu/${beatmapId}`
            : `https://osu.ppy.sh/users/${userId}`);

        allScores.push({
          scoreId: s.id || null,
          scoreUrl: s.id ? `https://osu.ppy.sh/scores/${s.id}` : mapUrl,
          player: {
            id: userId,
            username,
            avatarUrl: `https://a.ppy.sh/${userId}`,
            profileUrl: `https://osu.ppy.sh/users/${userId}`,
          },
          beatmap: {
            id: beatmapId,
            setId,
            title: beatmapset.title || 'Unknown Title',
            artist: beatmapset.artist || 'Unknown Artist',
            difficulty: beatmap.version || '',
            coverUrl:
              covers['card@2x'] ||
              covers.card ||
              covers['cover@2x'] ||
              covers.cover ||
              (setId ? `https://assets.ppy.sh/beatmaps/${setId}/covers/card@2x.jpg` : ''),
            url: mapUrl,
            maxCombo: beatmap.max_combo || null,
          },
          combo: typeof s.max_combo === 'number' ? s.max_combo : 0,
          accuracy: Number(((s.accuracy || 0) * 100).toFixed(2)),
          pp: Number((s.pp || 0).toFixed(2)),
          grade: s.rank || 'S',
          mods: extractMods(s.mods),
          endedAt: s.ended_at || s.created_at || null,
        });
      }

      process.stdout.write(`  [${i + 1}/${players.length}] ${player.username}\n`);
    } catch (err) {
      console.warn(`  Skipping ${player.username}: ${err.message}`);
    }

    await delay(120);
  }

  allScores.sort((a, b) => b.pp - a.pp);
  const mytNow = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const currentYear = mytNow.toISOString().slice(0, 4);
  const topScores = allScores.slice(0, TOP_PLAYS_LIMIT);
  const yearlyTopScores = allScores
    .filter((s) => {
      if (!s.endedAt || typeof s.endedAt !== 'string') return false;
      const d = new Date(s.endedAt);
      const yr = isNaN(d.getTime())
        ? s.endedAt.slice(0, 4)
        : new Date(d.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 4);
      return yr === currentYear;
    })
    .slice(0, TOP_PLAYS_LIMIT);

  const combinedScores = [...topScores, ...yearlyTopScores];
  const missingComboIds = Array.from(
    new Set(combinedScores.filter((s) => s.beatmap.id && !s.beatmap.maxCombo).map((s) => s.beatmap.id))
  ).slice(0, 100);

  if (missingComboIds.length > 0) {
    const comboById = new Map();
    for (let i = 0; i < missingComboIds.length; i += 50) {
      const chunk = missingComboIds.slice(i, i + 50);
      const qs = chunk.map((id) => `ids[]=${encodeURIComponent(id)}`).join('&');
      const bmData = await requestJson('GET', `https://osu.ppy.sh/api/v2/beatmaps?${qs}`, authHeaders);
      for (const bm of bmData.beatmaps || []) {
        if (bm && bm.id && typeof bm.max_combo === 'number') {
          comboById.set(bm.id, bm.max_combo);
        }
      }
    }
    for (const score of combinedScores) {
      const mc = comboById.get(score.beatmap.id);
      if (mc) score.beatmap.maxCombo = mc;
    }
  }

  let existingApiUrl = '';
  try {
    const existing = JSON.parse(fs.readFileSync(OUTPUT_PATH, 'utf8'));
    if (existing && typeof existing.apiUrl === 'string') {
      existingApiUrl = existing.apiUrl;
    }
  } catch (_) {
    // Ignore if file doesn't exist yet
  }

  const output = {
    apiUrl: existingApiUrl,
    country: COUNTRY,
    currentYear,
    updatedAt: new Date().toISOString(),
    scannedPlayers: players.length,
    records: topScores.map((score, idx) => ({
      rank: idx + 1,
      ...score,
    })),
    yearlyRecords: yearlyTopScores.map((score, idx) => ({
      rank: idx + 1,
      ...score,
    })),
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2) + '\n', 'utf8');
  console.log(`\nSaved top ${output.records.length} ${COUNTRY} PP plays to ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
