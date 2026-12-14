/**
 * Cloudflare Worker: osu! Malaysia PP Records & Daily Performance Tracker
 *
 * Endpoints:
 *   GET /          -> All-time highest osu!standard PP plays by Malaysian players
 *   GET /daily     -> Daily performance changes (UTC+8 MYT) for MY players who gained PP
 *                     or dropped in country rank
 *   GET /health    -> Worker status & KV binding check
 *
 * Subrequest budget per scheduled refresh (Cloudflare Workers Free Plan limit = 50):
 *   1 (OAuth token) + 1 (MY rankings p1 = top 50) + 40 (top 40 best scores) + 1 (beatmaps batch) = 43 <= 50
 */

const OSU_TOKEN_URL = 'https://osu.ppy.sh/oauth/token';
const OSU_API_BASE = 'https://osu.ppy.sh/api/v2';
const OSU_API_VERSION = '20220705';

const KV_PP_KEY = 'pp_records_v1';
const KV_DAILY_KEY = 'daily_performance_v1';
const KV_DAILY_BASELINE_KEY = 'daily_baseline_v1';
const KV_DAILY_LATEST_KEY = 'daily_latest_v1';

const CACHE_TTL_SECONDS = 1800; // 30 minutes
const MAX_SAFE_PLAYERS = 40; // Keep total subrequests safely <= 45 (under 50 limit)
const MAX_DAILY_PAGES = 3; // 3 pages * 50 = top 150 MY players

let memoryPpCache = {
  payload: null,
  expiresAt: 0,
};

let memoryDailyState = {
  baseline: null,
  latest: null,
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

function getMalaysiaDateString(date = new Date()) {
  const myt = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return myt.toISOString().slice(0, 10);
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
      const pa = MOD_PRIORITY[a.toUpperCase()] ?? 50;
      const pb = MOD_PRIORITY[b.toUpperCase()] ?? 50;
      return pa - pb;
    });
}

function parseExtraIds(raw) {
  if (!raw || typeof raw !== 'string') return [];
  return raw
    .split(',')
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n) && n > 0);
}

async function fetchCountryRankings(country, pageCount, token) {
  const pages = Math.min(MAX_DAILY_PAGES, Math.max(1, pageCount));
  const players = [];

  for (let page = 1; page <= pages; page++) {
    const data = await osuGet(
      `/rankings/osu/performance?country=${encodeURIComponent(country)}&cursor[page]=${page}`,
      token
    );

    const list = Array.isArray(data.ranking) ? data.ranking : [];
    for (let idx = 0; idx < list.length; idx++) {
      const entry = list[idx];
      const user = entry && entry.user;
      if (!user || !user.id) continue;

      players.push({
        id: user.id,
        username: user.username,
        avatarUrl: user.avatar_url || `https://a.ppy.sh/${user.id}`,
        profileUrl: `https://osu.ppy.sh/users/${user.id}`,
        globalRank: typeof entry.global_rank === 'number' ? entry.global_rank : null,
        countryRank: (page - 1) * 50 + (idx + 1),
        accuracy: typeof entry.hit_accuracy === 'number' ? Number(entry.hit_accuracy.toFixed(2)) : 0,
        rankedScore: typeof entry.ranked_score === 'number' ? entry.ranked_score : 0,
        totalScore: typeof entry.total_score === 'number' ? entry.total_score : 0,
        pp: typeof entry.pp === 'number' ? Number(entry.pp.toFixed(2)) : 0,
      });
    }
  }

  return players;
}

function buildSnapshotMap(players) {
  const map = {};
  for (const p of players) {
    map[String(p.id)] = {
      id: p.id,
      username: p.username,
      globalRank: p.globalRank,
      countryRank: p.countryRank,
      accuracy: p.accuracy,
      rankedScore: p.rankedScore,
      pp: p.pp,
    };
  }
  return map;
}

async function readKvJson(env, key) {
  if (!env.PP_RECORDS_KV) return null;
  try {
    const raw = await env.PP_RECORDS_KV.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

async function computeAndStoreDailyPerformance(env, country, livePlayers) {
  const nowIso = new Date().toISOString();
  const todayMyt = getMalaysiaDateString();
  const hasKv = Boolean(env.PP_RECORDS_KV);

  let baseline = hasKv ? await readKvJson(env, KV_DAILY_BASELINE_KEY) : memoryDailyState.baseline;
  const previousLatest = hasKv ? await readKvJson(env, KV_DAILY_LATEST_KEY) : memoryDailyState.latest;

  let baselineDirty = false;

  if (!baseline || !baseline.players || typeof baseline.players !== 'object') {
    baseline = {
      date: todayMyt,
      capturedAt: nowIso,
      players: buildSnapshotMap(livePlayers),
    };
    baselineDirty = true;
  } else if (baseline.date !== todayMyt) {
    // New Malaysia calendar day (UTC+8): roll over using the last recorded snapshot as today's baseline
    const rolloverPlayers =
      previousLatest && previousLatest.players && Object.keys(previousLatest.players).length > 0
        ? previousLatest.players
        : buildSnapshotMap(livePlayers);

    baseline = {
      date: todayMyt,
      capturedAt: (previousLatest && previousLatest.capturedAt) || nowIso,
      players: rolloverPlayers,
    };
    baselineDirty = true;
  }

  const dailyPlayers = [];

  for (const current of livePlayers) {
    const key = String(current.id);
    const base = baseline.players[key];

    if (!base) {
      // Newly entered top 50 mid-day: seed into today's baseline so subsequent gains are tracked accurately
      baseline.players[key] = {
        id: current.id,
        username: current.username,
        globalRank: current.globalRank,
        countryRank: current.countryRank,
        accuracy: current.accuracy,
        rankedScore: current.rankedScore,
        pp: current.pp,
      };
      baselineDirty = true;
      continue;
    }

    const ppDiff = Number((current.pp - base.pp).toFixed(2));
    const globalRankDiff =
      typeof base.globalRank === 'number' && typeof current.globalRank === 'number'
        ? base.globalRank - current.globalRank
        : 0;
    const countryRankDiff = base.countryRank - current.countryRank;
    const accuracyDiff = Number((current.accuracy - base.accuracy).toFixed(2));
    const rankedScoreDiff = current.rankedScore - base.rankedScore;

    const gainedPp = ppDiff >= 0.01;
    const countryRankDown = countryRankDiff < 0;

    // Only include players who gained PP today OR whose country rank dropped today
    if (!gainedPp && !countryRankDown) {
      continue;
    }

    dailyPlayers.push({
      id: current.id,
      username: current.username,
      avatarUrl: current.avatarUrl,
      profileUrl: current.profileUrl,
      globalRank: current.globalRank,
      globalRankDiff,
      countryRank: current.countryRank,
      countryRankDiff,
      accuracy: current.accuracy,
      accuracyDiff,
      rankedScore: current.rankedScore,
      rankedScoreDiff,
      pp: current.pp,
      ppDiff,
      reason: gainedPp
        ? countryRankDown
          ? 'pp_gain_rank_down'
          : 'pp_gain'
        : 'country_rank_down',
    });
  }

  // Sort: PP gainers first by highest ppDiff desc; then country-rank-down-only players by countryRank asc
  dailyPlayers.sort((a, b) => {
    const aGained = a.ppDiff >= 0.01 ? 1 : 0;
    const bGained = b.ppDiff >= 0.01 ? 1 : 0;
    if (aGained !== bGained) return bGained - aGained;
    if (aGained && bGained && b.ppDiff !== a.ppDiff) return b.ppDiff - a.ppDiff;
    return a.countryRank - b.countryRank;
  });

  const latestSnapshot = {
    date: todayMyt,
    capturedAt: nowIso,
    players: buildSnapshotMap(livePlayers),
  };

  const payload = {
    country,
    date: todayMyt,
    timezone: 'UTC+8',
    baselineCapturedAt: baseline.capturedAt,
    updatedAt: nowIso,
    scannedPlayers: livePlayers.length,
    hasKv,
    players: dailyPlayers,
  };

  memoryDailyState = {
    baseline,
    latest: latestSnapshot,
    payload,
    expiresAt: Date.now() + CACHE_TTL_SECONDS * 1000,
  };

  if (hasKv) {
    const writes = [
      env.PP_RECORDS_KV.put(KV_DAILY_LATEST_KEY, JSON.stringify(latestSnapshot)),
      env.PP_RECORDS_KV.put(KV_DAILY_KEY, JSON.stringify(payload)),
    ];
    if (baselineDirty) {
      writes.push(env.PP_RECORDS_KV.put(KV_DAILY_BASELINE_KEY, JSON.stringify(baseline)));
    }
    await Promise.all(writes);
  }

  return payload;
}

async function fetchPpRecords(env, preloadedRankedPlayers, existingToken) {
  const country = (env.COUNTRY_CODE || 'MY').toUpperCase();
  const scanLimit = Math.min(
    MAX_SAFE_PLAYERS,
    Math.max(5, parseInt(env.PLAYER_SCAN_LIMIT || '40', 10) || 40)
  );
  const topLimit = Math.min(
    50,
    Math.max(1, parseInt(env.TOP_PLAYS_LIMIT || '50', 10) || 50)
  );

  const token = existingToken || (await getAccessToken(env));

  // 1. Reuse page 1 ranked players if already fetched, otherwise fetch page 1
  const rankedUsers =
    Array.isArray(preloadedRankedPlayers) && preloadedRankedPlayers.length > 0
      ? preloadedRankedPlayers
      : await fetchCountryRankings(country, 1, token);

  const playerMap = new Map();
  for (const user of rankedUsers) {
    if (playerMap.size >= scanLimit) break;
    playerMap.set(user.id, {
      id: user.id,
      username: user.username,
      avatarUrl: user.avatarUrl || `https://a.ppy.sh/${user.id}`,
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

async function refreshDailyOnly(env) {
  const country = (env.COUNTRY_CODE || 'MY').toUpperCase();
  const dailyPages = Math.min(
    MAX_DAILY_PAGES,
    Math.max(1, parseInt(env.DAILY_SCAN_PAGES || '1', 10) || 1)
  );
  const token = await getAccessToken(env);
  const rankedPlayers = await fetchCountryRankings(country, dailyPages, token);
  return computeAndStoreDailyPerformance(env, country, rankedPlayers);
}

async function refreshAllAndStore(env) {
  const country = (env.COUNTRY_CODE || 'MY').toUpperCase();
  const dailyPages = Math.min(
    MAX_DAILY_PAGES,
    Math.max(1, parseInt(env.DAILY_SCAN_PAGES || '1', 10) || 1)
  );

  const token = await getAccessToken(env);
  const rankedPlayers = await fetchCountryRankings(country, dailyPages, token);

  // Update daily performance snapshot + compute diffs
  const dailyPayload = await computeAndStoreDailyPerformance(env, country, rankedPlayers);

  // Reuse page 1 ranked players to refresh PP records
  const ppPayload = await fetchPpRecords(env, rankedPlayers, token);

  if (!ppPayload.records || ppPayload.records.length === 0) {
    throw new Error('osu! API returned 0 PP records.');
  }

  const serialized = JSON.stringify(ppPayload);
  memoryPpCache = {
    payload: ppPayload,
    expiresAt: Date.now() + CACHE_TTL_SECONDS * 1000,
  };

  if (env.PP_RECORDS_KV) {
    await env.PP_RECORDS_KV.put(KV_PP_KEY, serialized);
  }

  return { ppPayload, dailyPayload };
}

function isAuthorizedRefresh(request, url, env) {
  const secret = env.REFRESH_SECRET;
  if (!secret) return true;
  const provided =
    url.searchParams.get('secret') ||
    (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  return provided === secret;
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      refreshAllAndStore(env).catch((err) => {
        console.error('Scheduled PP & daily refresh failed:', err);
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
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    if (pathname === '/health') {
      return jsonResponse(
        {
          ok: true,
          country: (env.COUNTRY_CODE || 'MY').toUpperCase(),
          hasKv: Boolean(env.PP_RECORDS_KV),
          dateMyt: getMalaysiaDateString(),
        },
        env
      );
    }

    const forceRefresh = url.searchParams.get('refresh') === '1';

    // === DAILY PERFORMANCE ENDPOINT: GET /daily ===
    if (pathname === '/daily') {
      if (forceRefresh) {
        if (!isAuthorizedRefresh(request, url, env)) {
          return jsonResponse({ error: 'Unauthorized refresh request' }, env, 401);
        }
        try {
          const daily = await refreshDailyOnly(env);
          return jsonResponse(daily, env, 200, {
            'Cache-Control': 'no-store',
            'X-Cache': 'REFRESH',
          });
        } catch (err) {
          return jsonResponse({ error: err.message }, env, 502);
        }
      }

      // 1. Fast path: Cloudflare KV (kept fresh by Cron Trigger)
      if (env.PP_RECORDS_KV) {
        const cached = await env.PP_RECORDS_KV.get(KV_DAILY_KEY);
        if (cached) {
          try {
            const parsed = JSON.parse(cached);
            if (parsed && parsed.date === getMalaysiaDateString()) {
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
          } catch (_) {
            // Fall through and refresh if cached JSON is malformed
          }
        }
      }

      // 2. Fallback: Memory cache
      if (memoryDailyState.payload && memoryDailyState.expiresAt > Date.now()) {
        return jsonResponse(memoryDailyState.payload, env, 200, {
          'Cache-Control': 'public, max-age=300, stale-while-revalidate=1800',
          'X-Cache': 'MEMORY',
        });
      }

      // 3. Cache miss: fetch lightweight rankings (2 subrequests) and initialize/compute daily
      try {
        const daily = await refreshDailyOnly(env);
        return jsonResponse(daily, env, 200, {
          'Cache-Control': 'public, max-age=300, stale-while-revalidate=1800',
          'X-Cache': 'MISS',
        });
      } catch (err) {
        return jsonResponse(
          {
            error: 'Failed to fetch daily performance',
            detail: err.message,
          },
          env,
          502
        );
      }
    }

    // === HIGHEST PP PLAYS ENDPOINT: GET / ===
    if (forceRefresh) {
      if (!isAuthorizedRefresh(request, url, env)) {
        return jsonResponse({ error: 'Unauthorized refresh request' }, env, 401);
      }
      try {
        const { ppPayload } = await refreshAllAndStore(env);
        return jsonResponse(ppPayload, env, 200, {
          'Cache-Control': 'no-store',
          'X-Cache': 'REFRESH',
        });
      } catch (err) {
        return jsonResponse({ error: err.message }, env, 502);
      }
    }

    // 1. Fast path: Cloudflare KV
    if (env.PP_RECORDS_KV) {
      const cached = await env.PP_RECORDS_KV.get(KV_PP_KEY);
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
    if (memoryPpCache.payload && memoryPpCache.expiresAt > Date.now()) {
      return jsonResponse(memoryPpCache.payload, env, 200, {
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=1800',
        'X-Cache': 'MEMORY',
      });
    }

    // 4. Cache miss: fetch live from osu! API and warm caches
    try {
      const { ppPayload } = await refreshAllAndStore(env);
      const response = jsonResponse(ppPayload, env, 200, {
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
