/**
 * Cloudflare Worker: osu! Malaysia Highest PP Plays Tracker
 *
 * Fetches the top Malaysian osu!standard players via osu! API v2 (client_credentials),
 * aggregates their highest PP plays, enriches beatmap max_combo in a single batch call,
 * and serves CORS-enabled JSON cached via Cloudflare KV (with Cache API fallback).
 *
 * Subrequest budget (Cloudflare Workers Free Plan limit = 50):
 *   1 (OAuth token) + 1 (MY rankings p1) + 40 (top 40 MY players) + 1 (beatmaps batch) = 43 <= 50
 */

const OSU_TOKEN_URL = 'https://osu.ppy.sh/oauth/token';
const OSU_API_BASE = 'https://osu.ppy.sh/api/v2';
const OSU_API_VERSION = '20220705';

const KV_KEY = 'pp_records_v1';
const CACHE_TTL_SECONDS = 1800; // 30 minutes
const MAX_SAFE_PLAYERS = 42; // Keep total subrequests safely below 50

let memoryCache = {
  payload: null,
  expiresAt: 0,
};

let tokenCache = {
  accessToken: null,
  expiresAt: 0,
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getCorsHeaders(env) {
  const origin = (env && env.ALLOWED_ORIGIN) || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
  };
}

function jsonResponse(body, env, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...getCorsHeaders(env),
      ...extraHeaders,
    },
  });
}

async function getAccessToken(env) {
  const now = Date.now();
  if (tokenCache.accessToken && tokenCache.expiresAt > now + 60_000) {
    return tokenCache.accessToken;
  }

  if (!env.OSU_CLIENT_ID || !env.OSU_CLIENT_SECRET) {
    throw new Error('Missing OSU_CLIENT_ID or OSU_CLIENT_SECRET worker secrets.');
  }

  const res = await fetch(OSU_TOKEN_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      client_id: Number(env.OSU_CLIENT_ID),
      client_secret: env.OSU_CLIENT_SECRET,
      grant_type: 'client_credentials',
      scope: 'public',
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`osu! OAuth failed (${res.status}): ${text}`);
  }

  const data = await res.json();
  tokenCache = {
    accessToken: data.access_token,
    expiresAt: now + (Number(data.expires_in) || 86400) * 1000,
  };
  return data.access_token;
}

async function osuGet(path, token) {
  const res = await fetch(`${OSU_API_BASE}${path}`, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      'x-api-version': OSU_API_VERSION,
    },
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`osu! API error ${res.status} on ${path}: ${text.slice(0, 200)}`);
  }

  return res.json();
}

function extractMods(rawMods) {
  if (!Array.isArray(rawMods)) return [];
  return rawMods
    .map((m) => (typeof m === 'string' ? m : m && m.acronym ? m.acronym : ''))
    .filter((acronym) => acronym && acronym !== 'CL');
}

function parseExtraIds(raw) {
  if (!raw || typeof raw !== 'string') return [];
  return raw
    .split(',')
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n) && n > 0);
}

async function fetchPpRecords(env) {
  const country = (env.COUNTRY_CODE || 'MY').toUpperCase();
  const scanLimit = Math.min(
    MAX_SAFE_PLAYERS,
    Math.max(5, parseInt(env.PLAYER_SCAN_LIMIT || '40', 10) || 40)
  );
  const topLimit = Math.min(
    50,
    Math.max(1, parseInt(env.TOP_PLAYS_LIMIT || '20', 10) || 20)
  );

  const token = await getAccessToken(env);

  // 1. Fetch top Malaysian players from country performance leaderboard (page 1 = top 50)
  const rankingData = await osuGet(
    `/rankings/osu/performance?country=${encodeURIComponent(country)}&cursor[page]=1`,
    token
  );

  const rankedUsers = (rankingData.ranking || [])
    .map((entry) => entry && entry.user)
    .filter((u) => u && u.id);

  const playerMap = new Map();
  for (const user of rankedUsers) {
    if (playerMap.size >= scanLimit) break;
    playerMap.set(user.id, {
      id: user.id,
      username: user.username,
      avatarUrl: user.avatar_url || `https://a.ppy.sh/${user.id}`,
    });
  }

  // Optionally include extra forced osu! user IDs (e.g. inactive MY record holders)
  for (const extraId of parseExtraIds(env.EXTRA_PLAYER_IDS)) {
    if (playerMap.size >= MAX_SAFE_PLAYERS) break;
    if (!playerMap.has(extraId)) {
      playerMap.set(extraId, {
        id: extraId,
        username: `User ${extraId}`,
        avatarUrl: `https://a.ppy.sh/${extraId}`,
      });
    }
  }

  const players = Array.from(playerMap.values());

  // 2. Fetch top plays for each scanned player in polite concurrent batches
  const allScores = [];
  const batchSize = 8;

  for (let i = 0; i < players.length; i += batchSize) {
    const batch = players.slice(i, i + batchSize);
    const results = await Promise.all(
      batch.map(async (player) => {
        try {
          const scores = await osuGet(
            `/users/${player.id}/scores/best?mode=osu&limit=100`,
            token
          );
          return { player, scores: Array.isArray(scores) ? scores : [] };
        } catch (err) {
          console.error(`Skipping player ${player.id}:`, err.message);
          return { player, scores: [] };
        }
      })
    );

    for (const { player, scores } of results) {
      for (const s of scores) {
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

        const scoreUrl = s.id
          ? `https://osu.ppy.sh/scores/${s.id}`
          : mapUrl;

        allScores.push({
          scoreId: s.id || null,
          scoreUrl,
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
    }

    if (i + batchSize < players.length) {
      await sleep(80);
    }
  }

  // 3. Sort globally by PP descending and slice top N
  allScores.sort((a, b) => b.pp - a.pp);
  const topScores = allScores.slice(0, topLimit);

  // 4. Enrich beatmap max_combo in a single batch call (up to 50 beatmaps)
  const missingComboIds = Array.from(
    new Set(
      topScores
        .filter((s) => s.beatmap.id && !s.beatmap.maxCombo)
        .map((s) => s.beatmap.id)
    )
  ).slice(0, 50);

  if (missingComboIds.length > 0) {
    try {
      const qs = missingComboIds.map((id) => `ids[]=${encodeURIComponent(id)}`).join('&');
      const bmData = await osuGet(`/beatmaps?${qs}`, token);
      const comboById = new Map();
      for (const bm of bmData.beatmaps || []) {
        if (bm && bm.id && typeof bm.max_combo === 'number') {
          comboById.set(bm.id, bm.max_combo);
        }
      }

      for (const score of topScores) {
        const mc = comboById.get(score.beatmap.id);
        if (mc) {
          score.beatmap.maxCombo = mc;
        }
      }
    } catch (err) {
      console.error('Beatmap max_combo batch fetch failed:', err.message);
    }
  }

  const records = topScores.map((score, idx) => ({
    rank: idx + 1,
    ...score,
  }));

  return {
    country,
    updatedAt: new Date().toISOString(),
    scannedPlayers: players.length,
    records,
  };
}

async function refreshAndStore(env) {
  const payload = await fetchPpRecords(env);

  // Avoid overwriting healthy cached data with an empty result on transient outages
  if (!payload.records || payload.records.length === 0) {
    throw new Error('osu! API returned 0 PP records.');
  }

  const serialized = JSON.stringify(payload);
  memoryCache = {
    payload,
    expiresAt: Date.now() + CACHE_TTL_SECONDS * 1000,
  };

  if (env.PP_RECORDS_KV) {
    await env.PP_RECORDS_KV.put(KV_KEY, serialized);
  }

  return payload;
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      refreshAndStore(env).catch((err) => {
        console.error('Scheduled PP records refresh failed:', err);
      })
    );
  },

  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: getCorsHeaders(env) });
    }

    if (request.method !== 'GET') {
      return jsonResponse({ error: 'Method not allowed' }, env, 405);
    }

    const url = new URL(request.url);

    if (url.pathname === '/health') {
      return jsonResponse(
        {
          ok: true,
          country: (env.COUNTRY_CODE || 'MY').toUpperCase(),
          hasKv: Boolean(env.PP_RECORDS_KV),
        },
        env
      );
    }

    // Optional manual refresh trigger: /?refresh=1 (requires REFRESH_SECRET if configured)
    const forceRefresh = url.searchParams.get('refresh') === '1';
    if (forceRefresh) {
      const secret = env.REFRESH_SECRET;
      const provided =
        url.searchParams.get('secret') ||
        (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');

      if (secret && provided !== secret) {
        return jsonResponse({ error: 'Unauthorized refresh request' }, env, 401);
      }

      try {
        const payload = await refreshAndStore(env);
        return jsonResponse(payload, env, 200, {
          'Cache-Control': 'no-store',
          'X-Cache': 'REFRESH',
        });
      } catch (err) {
        return jsonResponse({ error: err.message }, env, 502);
      }
    }

    // 1. Fast path: Cloudflare KV (kept fresh by Cron Trigger)
    if (env.PP_RECORDS_KV) {
      const cached = await env.PP_RECORDS_KV.get(KV_KEY);
      if (cached) {
        return new Response(cached, {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'public, max-age=300, stale-while-revalidate=1800',
            'X-Cache': 'KV',
            ...getCorsHeaders(env),
          },
        });
      }
    }

    // 2. Fallback: Cloudflare Edge Cache API
    const cache = caches.default;
    const cacheKey = new Request(`${url.origin}/__pp_records_cache_v1`, { method: 'GET' });
    const edgeCached = await cache.match(cacheKey);
    if (edgeCached) {
      const cloned = new Response(edgeCached.body, edgeCached);
      for (const [k, v] of Object.entries(getCorsHeaders(env))) {
        cloned.headers.set(k, v);
      }
      cloned.headers.set('X-Cache', 'EDGE');
      return cloned;
    }

    // 3. Fallback: Isolate memory cache
    if (memoryCache.payload && memoryCache.expiresAt > Date.now()) {
      return jsonResponse(memoryCache.payload, env, 200, {
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=1800',
        'X-Cache': 'MEMORY',
      });
    }

    // 4. Cache miss: fetch live from osu! API and warm caches
    try {
      const payload = await refreshAndStore(env);
      const response = jsonResponse(payload, env, 200, {
        'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}`,
        'X-Cache': 'MISS',
      });
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
      return response;
    } catch (err) {
      return jsonResponse(
        {
          error: 'Failed to fetch osu! Malaysia PP records',
          detail: err.message,
        },
        env,
        502
      );
    }
  },
};
