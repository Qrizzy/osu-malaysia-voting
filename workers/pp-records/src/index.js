/**
 * Cloudflare Worker: osu! Malaysia PP Records, Daily Performance & Page Views Tracker
 *
 * Endpoints:
 *   GET  /         -> Top 50 all-time & Top 50 current-year osu!standard PP plays by Malaysian players
 *   GET  /daily    -> Completed previous-day (UTC+8 MYT) daily performance for top 50 MY players,
 *                     published automatically every 12:00 AM MYT (falls back to live Day-1 gains
 *                     until the first midnight rollover completes)
 *   GET  /yearly   -> Current-year performance for top 150 MY players (last year vs. today),
 *                     seeded via osu!track for 2026 with missing-data warnings and our own
 *                     daily-merged KV year-end archive so 2027+ has exact baselines without osu!track
 *   GET  /views    -> Read total page views & top visitor countries (Cloudflare GeoIP)
 *   POST /views    -> Increment page view count for visitor's country and return updated stats
 *   GET  /health   -> Worker status, KV binding & yearly archive check
 *
 * Subrequest budget per scheduled refresh (Cloudflare Workers Free Plan limit = 50):
 *   1 (OAuth token) + 3 (MY rankings p1-3 = top 150) + 40 (top 40 best scores) + up to 2 (beatmaps batches) = 46 <= 50
 */

const OSU_TOKEN_URL = 'https://osu.ppy.sh/oauth/token';
const OSU_API_BASE = 'https://osu.ppy.sh/api/v2';
const OSU_API_VERSION = '20220705';
const OSUTRACK_API_BASE = 'https://osutrack-api.ameo.dev';

const KV_PP_KEY = 'pp_records_v2';
const KV_DAILY_LIVE_KEY = 'daily_performance_v1';
const KV_DAILY_PUBLISHED_KEY = 'daily_published_v1';
const KV_DAILY_BASELINE_KEY = 'daily_baseline_v1';
const KV_DAILY_LATEST_KEY = 'daily_latest_v1';
const KV_YEARLY_BASELINE_LEGACY_KEY = 'yearly_baseline_v1';
const KV_YEARLY_BASELINE_PREFIX = 'yearly_baseline_';
const KV_YEAR_END_ARCHIVE_PREFIX = 'yearly_yearend_';
const KV_YEARLY_CACHE_KEY = 'yearly_performance_v4';
const COVER_VERSION = 2;
const KV_VIEWS_KEY = 'page_views_v1';
const KV_VIEW_DEDUPE_PREFIX = 'view_dedupe_v1:';
const VIEW_COOLDOWN_SECONDS = 86400; // 24 hours per unique visitor

const BOT_UA_PATTERN =
  /bot|crawl|spider|slurp|mediapartners|bingpreview|facebookexternalhit|facebot|discordbot|twitterbot|whatsapp|telegrambot|slackbot|linkedinbot|pinterest|embedly|quora|outbrain|vkshare|w3c_validator|lighthouse|pagespeed|gtmetrix|pingdom|uptimerobot|headless|phantomjs|puppeteer|playwright|selenium|webdriver|curl|wget|python-requests|python-urllib|axios|node-fetch|go-http-client|java\/|httpclient|okhttp|libwww|postman|insomnia|bytespider|gptbot|claudebot|anthropic-ai|ccbot|ahrefs|semrush|mj12bot|dotbot|petalbot|yandex|baiduspider|duckduckbot|sogou|exabot|ia_archiver/i;

const memoryViewDedupe = new Map();

const CACHE_TTL_SECONDS = 1800; // 30 minutes
const MAX_SAFE_PLAYERS = 40; // Keep total subrequests safely <= 46 (under 50 limit)
const MAX_RANKING_PAGES = 3; // 3 pages * 50 = Top 150 MY players
const MAX_OSUTRACK_SEED_PER_REQ = 38; // 4 osu! API + 38 osu!track = 42 <= 50 free-tier limit
const YEARLY_APPROX_THRESHOLD_DAYS = 21;

let memoryPpCache = {
  payload: null,
  expiresAt: 0,
};

let memoryDailyState = {
  baseline: null,
  latest: null,
  published: null,
  live: null,
  expiresAt: 0,
};

let memoryYearlyState = {
  baseline: null,
  archive: null,
  payload: null,
  expiresAt: 0,
};

let memoryViewsState = {
  total: 0,
  countries: {},
  updatedAt: null,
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
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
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
  const pages = Math.min(MAX_RANKING_PAGES, Math.max(1, pageCount));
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

      const coverObj = user.cover || {};
      const coverUrl = coverObj.url || user.cover_url || coverObj.custom_url || '';

      players.push({
        id: user.id,
        username: user.username,
        avatarUrl: user.avatar_url || `https://a.ppy.sh/${user.id}`,
        coverUrl,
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

function computeDiffList(baselinePlayersMap, livePlayers, seedMissingIntoMap) {
  const results = [];
  let seededAny = false;

  for (const current of livePlayers) {
    const key = String(current.id);
    const base = baselinePlayersMap[key];

    if (!base) {
      if (seedMissingIntoMap) {
        baselinePlayersMap[key] = {
          id: current.id,
          username: current.username,
          globalRank: current.globalRank,
          countryRank: current.countryRank,
          accuracy: current.accuracy,
          rankedScore: current.rankedScore,
          pp: current.pp,
        };
        seededAny = true;
      }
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

    // Only include players who gained PP OR whose country rank dropped
    if (!gainedPp && !countryRankDown) {
      continue;
    }

    results.push({
      id: current.id,
      username: current.username,
      avatarUrl: current.avatarUrl,
      coverUrl: current.coverUrl || '',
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
  results.sort((a, b) => {
    const aGained = a.ppDiff >= 0.01 ? 1 : 0;
    const bGained = b.ppDiff >= 0.01 ? 1 : 0;
    if (aGained !== bGained) return bGained - aGained;
    if (aGained && bGained && b.ppDiff !== a.ppDiff) return b.ppDiff - a.ppDiff;
    return a.countryRank - b.countryRank;
  });

  return { results, seededAny };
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
  let published = hasKv ? await readKvJson(env, KV_DAILY_PUBLISHED_KEY) : memoryDailyState.published;

  let baselineDirty = false;
  let publishedDirty = false;

  if (!baseline || !baseline.players || typeof baseline.players !== 'object') {
    // First-ever initialization: capture baseline for today
    baseline = {
      date: todayMyt,
      capturedAt: nowIso,
      players: buildSnapshotMap(livePlayers),
    };
    baselineDirty = true;
  } else if (baseline.date !== todayMyt) {
    // 12:00 AM MYT rollover!
    // Publish the completed day's (baseline.date) full 24h performance using the midnight snapshot
    const completed = computeDiffList(baseline.players, livePlayers, false);
    published = {
      country,
      date: baseline.date,
      toDate: todayMyt,
      timezone: 'UTC+8',
      mode: 'midnight_summary',
      coverVersion: COVER_VERSION,
      baselineCapturedAt: baseline.capturedAt,
      updatedAt: nowIso,
      scannedPlayers: livePlayers.length,
      hasKv,
      players: completed.results,
    };
    publishedDirty = true;

    // Reset baseline to the fresh 12:00 AM MYT snapshot for the new day
    baseline = {
      date: todayMyt,
      capturedAt: nowIso,
      players: buildSnapshotMap(livePlayers),
    };
    baselineDirty = true;
  }

  // Compute today's live in-progress diffs against today's baseline
  const liveDiff = computeDiffList(baseline.players, livePlayers, true);
  if (liveDiff.seededAny) {
    baselineDirty = true;
  }

  const livePayload = {
    country,
    date: todayMyt,
    timezone: 'UTC+8',
    mode: 'live_today',
    coverVersion: COVER_VERSION,
    baselineCapturedAt: baseline.capturedAt,
    updatedAt: nowIso,
    scannedPlayers: livePlayers.length,
    hasKv,
    players: liveDiff.results,
  };

  const latestSnapshot = {
    date: todayMyt,
    capturedAt: nowIso,
    players: buildSnapshotMap(livePlayers),
  };

  memoryDailyState = {
    baseline,
    latest: latestSnapshot,
    published,
    live: livePayload,
    expiresAt: Date.now() + CACHE_TTL_SECONDS * 1000,
  };

  if (hasKv) {
    const writes = [
      env.PP_RECORDS_KV.put(KV_DAILY_LATEST_KEY, JSON.stringify(latestSnapshot)),
      env.PP_RECORDS_KV.put(KV_DAILY_LIVE_KEY, JSON.stringify(livePayload)),
    ];
    if (baselineDirty) {
      writes.push(env.PP_RECORDS_KV.put(KV_DAILY_BASELINE_KEY, JSON.stringify(baseline)));
    }
    if (publishedDirty && published) {
      writes.push(env.PP_RECORDS_KV.put(KV_DAILY_PUBLISHED_KEY, JSON.stringify(published)));
    }
    await Promise.all(writes);
  }

  // Return yesterday's published midnight summary once available; on Day 1 fall back to live today
  return published || livePayload;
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

  // 3. Sort globally by PP descending and slice top N (all-time + current MYT year)
  allScores.sort((a, b) => b.pp - a.pp);
  const currentYear = getMalaysiaDateString().slice(0, 4);
  const topScores = allScores.slice(0, topLimit);
  const yearlyTopScores = allScores
    .filter((s) => {
      if (!s.endedAt || typeof s.endedAt !== 'string') return false;
      const d = new Date(s.endedAt);
      const yr = isNaN(d.getTime()) ? s.endedAt.slice(0, 4) : getMalaysiaDateString(d).slice(0, 4);
      return yr === currentYear;
    })
    .slice(0, topLimit);

  // 4. Enrich beatmap max_combo in up to 2 batch calls (50 beatmaps per call)
  const combinedScores = [...topScores, ...yearlyTopScores];
  const missingComboIds = Array.from(
    new Set(
      combinedScores
        .filter((s) => s.beatmap.id && !s.beatmap.maxCombo)
        .map((s) => s.beatmap.id)
    )
  ).slice(0, 100);

  if (missingComboIds.length > 0) {
    const comboById = new Map();
    for (let i = 0; i < missingComboIds.length; i += 50) {
      const chunk = missingComboIds.slice(i, i + 50);
      try {
        const qs = chunk.map((id) => `ids[]=${encodeURIComponent(id)}`).join('&');
        const bmData = await osuGet(`/beatmaps?${qs}`, token);
        for (const bm of bmData.beatmaps || []) {
          if (bm && bm.id && typeof bm.max_combo === 'number') {
            comboById.set(bm.id, bm.max_combo);
          }
        }
      } catch (err) {
        console.error('Beatmap max_combo batch fetch failed:', err.message);
      }
    }

    for (const score of combinedScores) {
      const mc = comboById.get(score.beatmap.id);
      if (mc) {
        score.beatmap.maxCombo = mc;
      }
    }
  }

  const records = topScores.map((score, idx) => ({
    rank: idx + 1,
    ...score,
  }));

  const yearlyRecords = yearlyTopScores.map((score, idx) => ({
    rank: idx + 1,
    ...score,
  }));

  return {
    country,
    currentYear,
    updatedAt: new Date().toISOString(),
    scannedPlayers: players.length,
    records,
    yearlyRecords,
  };
}

function getDailyPages(env) {
  return Math.min(MAX_RANKING_PAGES, Math.max(1, parseInt(env.DAILY_SCAN_PAGES || '1', 10) || 1));
}

function getYearlyPages(env) {
  return Math.min(MAX_RANKING_PAGES, Math.max(1, parseInt(env.YEARLY_SCAN_PAGES || '3', 10) || 3));
}

async function enrichUserCovers(players, token) {
  const missing = players.filter((p) => p && p.id && !p.coverUrl);
  if (missing.length === 0) return;

  const coverById = new Map();
  for (let i = 0; i < missing.length; i += 50) {
    const chunk = missing.slice(i, i + 50);
    try {
      const qs = chunk.map((p) => `ids[]=${encodeURIComponent(p.id)}`).join('&');
      const data = await osuGet(`/users?${qs}`, token);
      const userList = Array.isArray(data) ? data : (data && Array.isArray(data.users) ? data.users : []);
      for (const u of userList) {
        if (!u || !u.id) continue;
        const coverObj = u.cover || {};
        // Always prefer cover.url (currently active cover, including default osu! covers) over stale custom_url
        const url = coverObj.url || u.cover_url || coverObj.custom_url || '';
        if (url) {
          coverById.set(u.id, url);
        }
      }
    } catch (err) {
      console.error('User cover batch fetch failed:', err.message);
    }
  }

  for (const p of players) {
    if (!p.coverUrl) {
      const url = coverById.get(p.id);
      if (url) p.coverUrl = url;
    }
  }
}

async function refreshDailyOnly(env) {
  const country = (env.COUNTRY_CODE || 'MY').toUpperCase();
  const dailyPages = getDailyPages(env);
  const token = await getAccessToken(env);
  const rankedPlayers = await fetchCountryRankings(country, dailyPages, token);
  await enrichUserCovers(rankedPlayers, token);
  return computeAndStoreDailyPerformance(env, country, rankedPlayers);
}

/**
 * Persist our own rolling Top-150 MY archive for the current year (writes once per MYT day).
 * Every player who appears in Top 150 is merged with their latest end-of-year stats so that
 * on Jan 1 of next year we have exact KV baselines (including exact MY rank) without osu!track.
 */
async function updateOwnYearEndArchive(env, country, livePlayers) {
  const todayMyt = getMalaysiaDateString();
  const currentYear = todayMyt.slice(0, 4);
  const nowIso = new Date().toISOString();
  const hasKv = Boolean(env.PP_RECORDS_KV);
  const archiveKey = `${KV_YEAR_END_ARCHIVE_PREFIX}${currentYear}`;

  let archive = hasKv ? await readKvJson(env, archiveKey) : memoryYearlyState.archive;
  const existingPlayers = archive && archive.players && typeof archive.players === 'object'
    ? archive.players
    : {};
  const existingCount = Object.keys(existingPlayers).length;
  const coverUpgradeNeeded =
    livePlayers.some((p) => Boolean(p.coverUrl)) &&
    (!archive || archive.coverVersion !== COVER_VERSION);
  const newlyAddedCovers = livePlayers.some(
    (p) => p.coverUrl && (!existingPlayers[String(p.id)] || existingPlayers[String(p.id)].coverUrl !== p.coverUrl)
  );

  // Write once per MYT calendar day (or immediately if first run / expanded / covers updated)
  if (
    archive &&
    archive.year === currentYear &&
    archive.date === todayMyt &&
    existingCount >= livePlayers.length &&
    !coverUpgradeNeeded &&
    !newlyAddedCovers
  ) {
    memoryYearlyState.archive = archive;
    return archive;
  }

  const mergedPlayers = { ...existingPlayers };

  for (const p of livePlayers) {
    const prev = mergedPlayers[String(p.id)] || {};
    mergedPlayers[String(p.id)] = {
      id: p.id,
      username: p.username,
      coverUrl: p.coverUrl || prev.coverUrl || '',
      pp: p.pp,
      globalRank: p.globalRank,
      countryRank: p.countryRank,
      accuracy: p.accuracy,
      rankedScore: p.rankedScore,
      capturedDate: todayMyt,
    };
  }

  const nextArchive = {
    country,
    year: currentYear,
    date: todayMyt,
    coverVersion: livePlayers.some((p) => Boolean(p.coverUrl))
      ? COVER_VERSION
      : (archive && archive.coverVersion) || 1,
    firstCapturedDate: (archive && archive.firstCapturedDate) || todayMyt,
    updatedAt: nowIso,
    trackedPlayers: Object.keys(mergedPlayers).length,
    players: mergedPlayers,
  };

  memoryYearlyState.archive = nextArchive;
  if (hasKv) {
    await env.PP_RECORDS_KV.put(archiveKey, JSON.stringify(nextArchive));
  }
  return nextArchive;
}

function formatIsoDayMonthYear(isoDate) {
  const m = (isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : isoDate || '';
}

async function fetchOsuTrackYearBaseline(userId, targetYearNum) {
  const prevYear = targetYearNum - 1;
  const from = `${prevYear}-10-01`;
  const to = `${targetYearNum}-04-01`;
  // Target: Jan 1 00:00:00 MYT (UTC+8) = Dec 31 16:00:00 UTC of previous year
  const targetMs = Date.UTC(prevYear, 11, 31, 16, 0, 0);

  try {
    const res = await fetch(
      `${OSUTRACK_API_BASE}/stats_history?user=${encodeURIComponent(userId)}&mode=0&from=${from}&to=${to}`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'osu-malaysia-tracker/1.0',
        },
      }
    );

    if (res.status === 404) {
      return { ok: true, missing: true, source: 'osutrack_none' };
    }
    if (!res.ok) {
      return { ok: false };
    }

    const history = await res.json();
    if (!Array.isArray(history) || history.length === 0) {
      return { ok: true, missing: true, source: 'osutrack_none' };
    }

    let bestSnap = null;
    let bestDiffMs = Infinity;

    for (const snap of history) {
      if (!snap || !snap.timestamp) continue;
      const ppVal = Number(snap.pp_raw);
      if (!Number.isFinite(ppVal) || ppVal <= 0) continue;
      const snapMs = Date.parse(snap.timestamp);
      if (isNaN(snapMs)) continue;
      const diffMs = Math.abs(snapMs - targetMs);
      if (diffMs < bestDiffMs) {
        bestDiffMs = diffMs;
        bestSnap = { snap, snapMs };
      }
    }

    if (!bestSnap) {
      return { ok: true, missing: true, source: 'osutrack_none' };
    }

    const { snap, snapMs } = bestSnap;
    const daysFromJan1 = Math.round(bestDiffMs / 86400000);
    const pp = Number(Number(snap.pp_raw).toFixed(2));
    const globalRank = Number.isFinite(Number(snap.pp_rank)) ? Math.round(Number(snap.pp_rank)) : null;
    const accuracy = Number.isFinite(Number(snap.accuracy))
      ? Number(Number(snap.accuracy).toFixed(2))
      : null;
    const rankedScore = Number.isFinite(Number(snap.ranked_score))
      ? Math.round(Number(snap.ranked_score))
      : null;

    return {
      ok: true,
      missing: false,
      source: 'osutrack',
      baselineDate: getMalaysiaDateString(new Date(snapMs)),
      daysFromJan1,
      pp,
      globalRank,
      countryRank: null,
      accuracy,
      rankedScore,
    };
  } catch (_) {
    return { ok: false };
  }
}

async function computeAndStoreYearlyPerformance(
  env,
  country,
  livePlayers,
  { allowOsuTrackSeed = true, forceReseed = false } = {}
) {
  const nowIso = new Date().toISOString();
  const todayMyt = getMalaysiaDateString();
  const currentYear = todayMyt.slice(0, 4);
  const yearNum = parseInt(currentYear, 10) || 2026;
  const prevYear = String(yearNum - 1);
  const hasKv = Boolean(env.PP_RECORDS_KV);
  const baselineKey = `${KV_YEARLY_BASELINE_PREFIX}${currentYear}`;
  const prevArchiveKey = `${KV_YEAR_END_ARCHIVE_PREFIX}${prevYear}`;

  // Always keep our own Top-150 archive updated (1 KV write/day) for next year's exact baseline!
  const ownArchive = await updateOwnYearEndArchive(env, country, livePlayers);

  let baseline = forceReseed
    ? null
    : hasKv
      ? await readKvJson(env, baselineKey)
      : memoryYearlyState.baseline && memoryYearlyState.baseline.year === currentYear
        ? memoryYearlyState.baseline
        : null;

  let baselineDirty = false;

  // Migrate any already-seeded baselines from legacy key (yearly_baseline_v1) for the same year
  if (!baseline && !forceReseed && hasKv) {
    const legacy = await readKvJson(env, KV_YEARLY_BASELINE_LEGACY_KEY);
    if (legacy && legacy.year === currentYear && legacy.players && typeof legacy.players === 'object') {
      baseline = legacy;
      baselineDirty = true;
    }
  }

  if (!baseline || !baseline.players || typeof baseline.players !== 'object') {
    // Prefer our own saved year-end KV archive from previous year (exact MY rank + stats, zero osu!track!)
    const prevArchive = hasKv ? await readKvJson(env, prevArchiveKey) : null;
    const seededFromOwn = {};

    if (prevArchive && prevArchive.players && typeof prevArchive.players === 'object') {
      for (const [idKey, snap] of Object.entries(prevArchive.players)) {
        if (!snap || typeof snap.pp !== 'number') continue;
        seededFromOwn[idKey] = {
          missing: false,
          source: 'kv_own',
          baselineDate: snap.capturedDate || prevArchive.date || `${prevYear}-12-31`,
          daysFromJan1: 0,
          pp: snap.pp,
          globalRank: typeof snap.globalRank === 'number' ? snap.globalRank : null,
          countryRank: typeof snap.countryRank === 'number' ? snap.countryRank : null,
          accuracy: typeof snap.accuracy === 'number' ? snap.accuracy : null,
          rankedScore: typeof snap.rankedScore === 'number' ? snap.rankedScore : null,
        };
      }
    }

    const hasOwnSeeds = Object.keys(seededFromOwn).length > 0;

    // On Jan 1 MYT itself, also capture any current Top-150 newcomer directly as exact Jan 1 baseline
    if (todayMyt === `${currentYear}-01-01`) {
      for (const p of livePlayers) {
        const key = String(p.id);
        if (!seededFromOwn[key]) {
          seededFromOwn[key] = {
            missing: false,
            source: 'kv_jan1',
            baselineDate: todayMyt,
            daysFromJan1: 0,
            pp: p.pp,
            globalRank: p.globalRank,
            countryRank: p.countryRank,
            accuracy: p.accuracy,
            rankedScore: p.rankedScore,
          };
        }
      }
    }

    baseline = {
      year: currentYear,
      source: hasOwnSeeds || todayMyt === `${currentYear}-01-01` ? 'kv_own' : 'osutrack',
      capturedAt: nowIso,
      players: seededFromOwn,
    };
    baselineDirty = true;
  }

  // Find live players missing from baseline and seed incrementally via osu!track fallback
  const unseeded = livePlayers.filter((p) => !baseline.players[String(p.id)]);
  let seedingRemaining = unseeded.length;

  if (allowOsuTrackSeed && unseeded.length > 0) {
    const toSeed = unseeded.slice(0, MAX_OSUTRACK_SEED_PER_REQ);
    const batchSize = 8;

    for (let i = 0; i < toSeed.length; i += batchSize) {
      const batch = toSeed.slice(i, i + batchSize);
      const seededResults = await Promise.all(
        batch.map(async (p) => ({
          id: p.id,
          entry: await fetchOsuTrackYearBaseline(p.id, yearNum),
        }))
      );

      for (const { id, entry } of seededResults) {
        if (entry && entry.ok) {
          const { ok, ...stored } = entry;
          baseline.players[String(id)] = stored;
          baselineDirty = true;
        }
      }

      if (i + batchSize < toSeed.length) {
        await sleep(60);
      }
    }

    seedingRemaining = livePlayers.filter((p) => !baseline.players[String(p.id)]).length;
  }

  const players = [];
  let missingCount = 0;
  let approxCount = 0;

  const archivePlayersMap = (ownArchive && ownArchive.players) || {};

  for (const current of livePlayers) {
    const base = baseline.players[String(current.id)];
    const archivedEntry = archivePlayersMap[String(current.id)];
    const resolvedCoverUrl = current.coverUrl || (archivedEntry && archivedEntry.coverUrl) || '';

    if (!base || base.missing) {
      missingCount++;
      players.push({
        id: current.id,
        username: current.username,
        avatarUrl: current.avatarUrl,
        coverUrl: resolvedCoverUrl,
        profileUrl: current.profileUrl,
        globalRank: current.globalRank,
        globalRankDiff: 0,
        countryRank: current.countryRank,
        countryRankDiff: 0,
        accuracy: current.accuracy,
        accuracyDiff: 0,
        rankedScore: current.rankedScore,
        rankedScoreDiff: 0,
        pp: current.pp,
        ppDiff: 0,
        missingData: true,
        dataWarning: 'missing',
        warningText: base
          ? `No late-${yearNum - 1} / early-${yearNum} osu!track data found for this player.`
          : 'Loading historical baseline...',
        baselineDate: null,
        baselineSource: base ? base.source : null,
      });
      continue;
    }

    const ppDiff = Number((current.pp - Number(base.pp || 0)).toFixed(2));
    const globalRankDiff =
      typeof base.globalRank === 'number' && typeof current.globalRank === 'number'
        ? base.globalRank - current.globalRank
        : 0;
    const countryRankDiff =
      typeof base.countryRank === 'number' ? base.countryRank - current.countryRank : 0;
    const accuracyDiff =
      typeof base.accuracy === 'number'
        ? Number((current.accuracy - base.accuracy).toFixed(2))
        : 0;
    const rankedScoreDiff =
      typeof base.rankedScore === 'number'
        ? Math.round(current.rankedScore - base.rankedScore)
        : 0;

    const isApprox =
      base.source === 'osutrack' && Number(base.daysFromJan1 || 0) > YEARLY_APPROX_THRESHOLD_DAYS;
    if (isApprox) approxCount++;

    const sourceLabel =
      base.source === 'kv_own' || base.source === 'kv_jan1'
        ? `Saved KV baseline (${formatIsoDayMonthYear(base.baselineDate)})`
        : isApprox
          ? `Approximate baseline: closest osu!track snapshot is from ${formatIsoDayMonthYear(base.baselineDate)} (no historical MY rank).`
          : base.baselineDate
            ? `Baseline from osu!track (${formatIsoDayMonthYear(base.baselineDate)}; MY rank history unavailable).`
            : null;

    players.push({
      id: current.id,
      username: current.username,
      avatarUrl: current.avatarUrl,
      coverUrl: resolvedCoverUrl,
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
      missingData: false,
      dataWarning: isApprox ? 'approx' : null,
      warningText: sourceLabel,
      baselineDate: base.baselineDate || null,
      baselineSource: base.source || null,
    });
  }

  // Default sort: valid data first by PP gains desc, missing-data players after by MY rank asc
  players.sort((a, b) => {
    if (Boolean(a.missingData) !== Boolean(b.missingData)) {
      return a.missingData ? 1 : -1;
    }
    if (!a.missingData && b.ppDiff !== a.ppDiff) {
      return b.ppDiff - a.ppDiff;
    }
    return a.countryRank - b.countryRank;
  });

  const payload = {
    country,
    year: currentYear,
    prevYear,
    source: baseline.source || 'osutrack',
    coverVersion: COVER_VERSION,
    updatedAt: nowIso,
    scannedPlayers: livePlayers.length,
    missingCount,
    approxCount,
    seedingRemaining,
    ownArchiveDate: (ownArchive && ownArchive.date) || todayMyt,
    ownArchivePlayers: (ownArchive && ownArchive.trackedPlayers) || livePlayers.length,
    hasKv,
    players,
  };

  memoryYearlyState = {
    baseline,
    archive: ownArchive,
    payload,
    expiresAt: Date.now() + CACHE_TTL_SECONDS * 1000,
  };

  if (hasKv) {
    const writes = [env.PP_RECORDS_KV.put(KV_YEARLY_CACHE_KEY, JSON.stringify(payload))];
    if (baselineDirty) {
      writes.push(env.PP_RECORDS_KV.put(baselineKey, JSON.stringify(baseline)));
    }
    await Promise.all(writes);
  }

  return payload;
}

async function refreshYearlyOnly(env, forceReseed = false) {
  const country = (env.COUNTRY_CODE || 'MY').toUpperCase();
  const yearlyPages = getYearlyPages(env);
  const token = await getAccessToken(env);
  const rankedPlayers = await fetchCountryRankings(country, yearlyPages, token);
  await enrichUserCovers(rankedPlayers, token);
  return computeAndStoreYearlyPerformance(env, country, rankedPlayers, {
    allowOsuTrackSeed: true,
    forceReseed,
  });
}

async function refreshAllAndStore(env) {
  const country = (env.COUNTRY_CODE || 'MY').toUpperCase();
  const dailyPages = getDailyPages(env);
  const yearlyPages = getYearlyPages(env);
  const fetchPages = Math.max(dailyPages, yearlyPages);

  const token = await getAccessToken(env);
  const allRankedPlayers = await fetchCountryRankings(country, fetchPages, token);
  const dailyPlayers = allRankedPlayers.slice(0, dailyPages * 50);
  const yearlyPlayers = allRankedPlayers.slice(0, yearlyPages * 50);

  // Fetch active profile covers (cover.url) for Top 50 daily players in 1 batch call (47/50 subrequests total)
  await enrichUserCovers(dailyPlayers, token);

  // Update daily performance snapshot (Top 50) + midnight publish if 12:00 AM MYT rolled over
  const dailyPayload = await computeAndStoreDailyPerformance(env, country, dailyPlayers);

  // Always archive today's Top 150 snapshot for next year (1 KV write/day) and refresh yearly cache if baseline exists (0 extra subrequests)
  const currentYear = getMalaysiaDateString().slice(0, 4);
  const baselineKey = `${KV_YEARLY_BASELINE_PREFIX}${currentYear}`;
  const existingYearlyBaseline = env.PP_RECORDS_KV
    ? (await readKvJson(env, baselineKey)) || (await readKvJson(env, KV_YEARLY_BASELINE_LEGACY_KEY))
    : memoryYearlyState.baseline;

  if (existingYearlyBaseline) {
    await computeAndStoreYearlyPerformance(env, country, yearlyPlayers, {
      allowOsuTrackSeed: false,
    }).catch((err) => console.error('Yearly refresh in cron failed:', err));
  } else {
    await updateOwnYearEndArchive(env, country, yearlyPlayers).catch((err) =>
      console.error('Year-end archive update failed:', err)
    );
  }

  // Reuse page 1 ranked players to refresh PP records (all-time + current year)
  const ppPayload = await fetchPpRecords(env, dailyPlayers, token);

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

function formatViewsResponse(state, hasKv) {
  const countriesObj = (state && state.countries) || {};
  const countries = Object.entries(countriesObj)
    .map(([code, count]) => ({ code, count: Number(count) || 0 }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));

  return {
    total: Number((state && state.total) || 0),
    countries,
    updatedAt: (state && state.updatedAt) || null,
    hasKv,
  };
}

function normalizeCountryCode(raw) {
  if (!raw || typeof raw !== 'string') return 'XX';
  const code = raw.trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(code) && code !== 'T1') return code;
  return 'XX';
}

function isLikelyBotOrPrefetch(request, env) {
  const ua = (request.headers.get('User-Agent') || '').trim();
  if (!ua || ua.length < 15 || BOT_UA_PATTERN.test(ua)) {
    return true;
  }

  // Ignore browser link prefetch/prerender requests
  const purpose = (
    request.headers.get('Sec-Purpose') ||
    request.headers.get('Purpose') ||
    ''
  ).toLowerCase();
  if (purpose.includes('prefetch') || purpose.includes('prerender')) {
    return true;
  }

  // Require real browser Origin header matching allowed site (blocks raw curl/scripts)
  const origin = (request.headers.get('Origin') || '').trim().toLowerCase();
  if (!origin) {
    return true;
  }

  const allowedRaw = (env && env.ALLOWED_VIEWS_ORIGINS) || 'https://osumy.chiyuu.me,http://localhost:4200,http://127.0.0.1:4200';
  const allowedList = allowedRaw
    .split(',')
    .map((s) => s.trim().toLowerCase().replace(/\/+$/, ''))
    .filter(Boolean);

  if (allowedList.length > 0 && !allowedList.includes('*')) {
    const normalizedOrigin = origin.replace(/\/+$/, '');
    if (!allowedList.includes(normalizedOrigin)) {
      return true;
    }
  }

  return false;
}

async function computeVisitorHash(request) {
  const ip = request.headers.get('CF-Connecting-IP') || '0.0.0.0';
  const ua = request.headers.get('User-Agent') || '';
  const data = new TextEncoder().encode(`${ip}|${ua}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 16; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

async function handleViews(request, env) {
  const hasKv = Boolean(env.PP_RECORDS_KV);
  let state = hasKv ? await readKvJson(env, KV_VIEWS_KEY) : memoryViewsState;

  if (!state || typeof state !== 'object') {
    state = { total: 0, countries: {}, updatedAt: null };
  }
  if (!state.countries || typeof state.countries !== 'object') {
    state.countries = {};
  }

  let counted = false;

  if (request.method === 'POST' && !isLikelyBotOrPrefetch(request, env)) {
    const visitorHash = await computeVisitorHash(request);
    const dedupeKey = `${KV_VIEW_DEDUPE_PREFIX}${visitorHash}`;
    const now = Date.now();

    let alreadySeen = false;
    if (hasKv) {
      const existing = await env.PP_RECORDS_KV.get(dedupeKey);
      alreadySeen = Boolean(existing);
    } else {
      const expiresAt = memoryViewDedupe.get(dedupeKey) || 0;
      alreadySeen = expiresAt > now;
    }

    if (!alreadySeen) {
      const cfCountry = request.cf && request.cf.country;
      const country = normalizeCountryCode(cfCountry);

      state.total = (Number(state.total) || 0) + 1;
      state.countries[country] = (Number(state.countries[country]) || 0) + 1;
      state.updatedAt = new Date().toISOString();
      counted = true;

      memoryViewsState = state;
      memoryViewDedupe.set(dedupeKey, now + VIEW_COOLDOWN_SECONDS * 1000);

      if (hasKv) {
        await Promise.all([
          env.PP_RECORDS_KV.put(dedupeKey, '1', { expirationTtl: VIEW_COOLDOWN_SECONDS }),
          env.PP_RECORDS_KV.put(KV_VIEWS_KEY, JSON.stringify(state)),
        ]);
      }
    }
  } else if (hasKv) {
    memoryViewsState = state;
  }

  return jsonResponse({ ...formatViewsResponse(state, hasKv), counted }, env, 200, {
    'Cache-Control': 'no-store',
  });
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

    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    // === PAGE VIEWS ENDPOINT: GET /views or POST /views ===
    if (pathname === '/views') {
      if (request.method !== 'GET' && request.method !== 'POST') {
        return jsonResponse({ error: 'Method not allowed' }, env, 405);
      }
      try {
        return await handleViews(request, env);
      } catch (err) {
        return jsonResponse({ error: 'Failed to handle page views', detail: err.message }, env, 502);
      }
    }

    if (request.method !== 'GET') {
      return jsonResponse({ error: 'Method not allowed' }, env, 405);
    }

    if (pathname === '/health') {
      const todayMyt = getMalaysiaDateString();
      const currentYear = todayMyt.slice(0, 4);
      const ownArchive = env.PP_RECORDS_KV
        ? await readKvJson(env, `${KV_YEAR_END_ARCHIVE_PREFIX}${currentYear}`)
        : memoryYearlyState.archive;
      return jsonResponse(
        {
          ok: true,
          country: (env.COUNTRY_CODE || 'MY').toUpperCase(),
          hasKv: Boolean(env.PP_RECORDS_KV),
          dateMyt: todayMyt,
          dailyTarget: getDailyPages(env) * 50,
          yearlyTarget: getYearlyPages(env) * 50,
          ownArchiveDate: (ownArchive && ownArchive.date) || null,
          ownArchivePlayers: (ownArchive && ownArchive.trackedPlayers) || 0,
        },
        env
      );
    }

    const forceRefresh = url.searchParams.get('refresh') === '1';

    // === YEARLY PERFORMANCE ENDPOINT: GET /yearly ===
    if (pathname === '/yearly') {
      const forceReseed = url.searchParams.get('reseed') === '1';

      if (forceRefresh || forceReseed) {
        if (!isAuthorizedRefresh(request, url, env)) {
          return jsonResponse({ error: 'Unauthorized refresh request' }, env, 401);
        }
        try {
          const yearly = await refreshYearlyOnly(env, forceReseed);
          return jsonResponse(yearly, env, 200, {
            'Cache-Control': 'no-store',
            'X-Cache': forceReseed ? 'RESEED' : 'REFRESH',
          });
        } catch (err) {
          return jsonResponse({ error: err.message }, env, 502);
        }
      }

      const currentYear = getMalaysiaDateString().slice(0, 4);
      const expectedYearlyCount = getYearlyPages(env) * 50;

      if (env.PP_RECORDS_KV) {
        const cachedObj = await readKvJson(env, KV_YEARLY_CACHE_KEY);
        const ageMs = cachedObj && cachedObj.updatedAt ? Date.now() - Date.parse(cachedObj.updatedAt) : Infinity;
        if (
          cachedObj &&
          cachedObj.year === currentYear &&
          cachedObj.seedingRemaining === 0 &&
          (cachedObj.scannedPlayers || 0) >= expectedYearlyCount &&
          ageMs < CACHE_TTL_SECONDS * 1000
        ) {
          return jsonResponse(cachedObj, env, 200, {
            'Cache-Control': 'public, max-age=300, stale-while-revalidate=1800',
            'X-Cache': 'KV',
          });
        }
      } else if (
        memoryYearlyState.payload &&
        memoryYearlyState.payload.year === currentYear &&
        memoryYearlyState.payload.seedingRemaining === 0 &&
        (memoryYearlyState.payload.scannedPlayers || 0) >= expectedYearlyCount &&
        memoryYearlyState.expiresAt > Date.now()
      ) {
        return jsonResponse(memoryYearlyState.payload, env, 200, {
          'Cache-Control': 'public, max-age=300, stale-while-revalidate=1800',
          'X-Cache': 'MEMORY',
        });
      }

      try {
        const yearly = await refreshYearlyOnly(env, false);
        return jsonResponse(yearly, env, 200, {
          'Cache-Control':
            yearly.seedingRemaining > 0
              ? 'no-store'
              : 'public, max-age=300, stale-while-revalidate=1800',
          'X-Cache': yearly.seedingRemaining > 0 ? 'SEEDING' : 'MISS',
        });
      } catch (err) {
        return jsonResponse(
          {
            error: 'Failed to fetch yearly performance',
            detail: err.message,
          },
          env,
          502
        );
      }
    }

    // === DAILY PERFORMANCE ENDPOINT: GET /daily ===
    if (pathname === '/daily') {
      const wantLive = url.searchParams.get('mode') === 'live';

      if (forceRefresh) {
        if (!isAuthorizedRefresh(request, url, env)) {
          return jsonResponse({ error: 'Unauthorized refresh request' }, env, 401);
        }
        try {
          await refreshDailyOnly(env);
          const result = wantLive
            ? (await readKvJson(env, KV_DAILY_LIVE_KEY)) || memoryDailyState.live
            : (await readKvJson(env, KV_DAILY_PUBLISHED_KEY)) ||
              (await readKvJson(env, KV_DAILY_LIVE_KEY)) ||
              memoryDailyState.published ||
              memoryDailyState.live;
          return jsonResponse(result, env, 200, {
            'Cache-Control': 'no-store',
            'X-Cache': 'REFRESH',
          });
        } catch (err) {
          return jsonResponse({ error: err.message }, env, 502);
        }
      }

      // Check if Malaysia midnight rolled over since baseline was stored
      const todayMyt = getMalaysiaDateString();
      if (env.PP_RECORDS_KV) {
        const baseline = await readKvJson(env, KV_DAILY_BASELINE_KEY);
        if (baseline && baseline.date && baseline.date !== todayMyt) {
          try {
            await refreshDailyOnly(env);
          } catch (err) {
            console.error('Midnight rollover refresh failed:', err);
          }
        }

        // Prefer published midnight summary (yesterday's full 24h performance); fall back to Day-1 live
        const publishedObj = !wantLive ? await readKvJson(env, KV_DAILY_PUBLISHED_KEY) : null;
        const cachedObj = publishedObj || (await readKvJson(env, KV_DAILY_LIVE_KEY));
        if (cachedObj && cachedObj.coverVersion === COVER_VERSION) {
          return jsonResponse(cachedObj, env, 200, {
            'Cache-Control': 'public, max-age=300, stale-while-revalidate=1800',
            'X-Cache': publishedObj ? 'KV-PUBLISHED' : 'KV-LIVE',
          });
        }
        if (publishedObj && publishedObj.coverVersion !== COVER_VERSION) {
          try {
            const token = await getAccessToken(env);
            if (Array.isArray(publishedObj.players) && publishedObj.players.length > 0) {
              for (const p of publishedObj.players) p.coverUrl = '';
              await enrichUserCovers(publishedObj.players, token);
            }
            publishedObj.coverVersion = COVER_VERSION;
            await env.PP_RECORDS_KV.put(KV_DAILY_PUBLISHED_KEY, JSON.stringify(publishedObj));
            return jsonResponse(publishedObj, env, 200, {
              'Cache-Control': 'public, max-age=300, stale-while-revalidate=1800',
              'X-Cache': 'KV-PUBLISHED-UPGRADED',
            });
          } catch (_) {
            // Fall through to refreshDailyOnly
          }
        }
      }

      // Fallback: Memory cache
      const memPayload = wantLive
        ? memoryDailyState.live
        : memoryDailyState.published || memoryDailyState.live;
      if (memPayload && memoryDailyState.expiresAt > Date.now()) {
        return jsonResponse(memPayload, env, 200, {
          'Cache-Control': 'public, max-age=300, stale-while-revalidate=1800',
          'X-Cache': 'MEMORY',
        });
      }

      // Cache miss: fetch lightweight rankings (2 subrequests) and initialize/compute daily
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
    const cacheKey = new Request(`${url.origin}/__pp_records_cache_v2`, { method: 'GET' });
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
