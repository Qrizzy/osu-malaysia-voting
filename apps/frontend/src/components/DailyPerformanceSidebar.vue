<template>
  <aside class="dp-wrapper">
    <div class="dp-header d-flex align-center justify-center mb-2">
      <v-icon small color="#ffb347" class="mr-2">mdi-trending-up</v-icon>
      <h2 class="dp-title font-weight-bold text-subtitle-1 mb-0">
        Daily Performance
      </h2>
    </div>

    <div class="dp-panel">
      <!-- Loading Skeletons -->
      <div v-if="loading" class="dp-list">
        <div v-for="n in 4" :key="'dp-skel-' + n" class="dp-skeleton">
          <div class="dp-skel-left">
            <div class="dp-skel-line dp-skel-name"></div>
            <div class="dp-skel-avatar"></div>
          </div>
          <div class="dp-skel-right">
            <div class="dp-skel-row">
              <div class="dp-skel-line dp-skel-stat"></div>
              <div class="dp-skel-line dp-skel-stat"></div>
            </div>
            <div class="dp-skel-row">
              <div class="dp-skel-line dp-skel-stat"></div>
              <div class="dp-skel-line dp-skel-stat"></div>
            </div>
            <div class="dp-skel-row dp-skel-bottom">
              <div class="dp-skel-line dp-skel-score"></div>
              <div class="dp-skel-line dp-skel-pp"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Daily Performance Player Cards -->
      <div v-else-if="players.length > 0" class="dp-list">
        <a
          v-for="player in players"
          :key="player.id"
          :href="player.profileUrl || `https://osu.ppy.sh/users/${player.id}`"
          target="_blank"
          rel="noopener noreferrer"
          :class="['dp-card text-decoration-none', { 'dp-card--rank-down': isRankDownOnly(player) }]"
          :title="buildCardTooltip(player)"
        >
          <div class="dp-card-content">
            <!-- Left Column: Player Name + Square Avatar (matching PpRecordsSidebar) -->
            <div class="dp-player-col">
              <span class="dp-player-name" :title="player.username">
                {{ player.username }}
              </span>
              <div class="dp-avatar-box">
                <img
                  :src="player.avatarUrl || `https://a.ppy.sh/${player.id}`"
                  :alt="player.username"
                  loading="lazy"
                  class="dp-avatar-img"
                />
                <span class="dp-country-tag">
                  #{{ player.countryRank }}
                </span>
              </div>
            </div>

            <!-- Right Column: Rank, Acc, Score, PP Deltas -->
            <div class="dp-stats-col">
              <!-- Top Grid: Global Rank & Country Rank -->
              <div class="dp-stat-grid">
                <div class="dp-stat-item" :title="player.globalRank ? `Global #${formatInt(player.globalRank)}` : 'Global Rank'">
                  <span class="dp-stat-label">Global</span>
                  <span class="dp-stat-val-group">
                    <span class="dp-stat-current">#{{ formatInt(player.globalRank) }}</span>
                    <span :class="['dp-delta', deltaClass(player.globalRankDiff)]">
                      {{ formatSignedInt(player.globalRankDiff) }}
                    </span>
                  </span>
                </div>

                <div class="dp-stat-item" :title="`Malaysia #${player.countryRank}`">
                  <span class="dp-stat-label">MY Rank</span>
                  <span class="dp-stat-val-group">
                    <span class="dp-stat-current">#{{ player.countryRank }}</span>
                    <span :class="['dp-delta', deltaClass(player.countryRankDiff)]">
                      {{ formatSignedInt(player.countryRankDiff) }}
                    </span>
                  </span>
                </div>

                <div class="dp-stat-item" :title="`Current Accuracy: ${player.accuracy.toFixed(2)}%`">
                  <span class="dp-stat-label">Acc</span>
                  <span :class="['dp-delta', deltaClass(player.accuracyDiff)]">
                    {{ formatSignedPercent(player.accuracyDiff) }}
                  </span>
                </div>

                <div class="dp-stat-item" :title="`Ranked Score: ${formatSignedInt(player.rankedScoreDiff)}`">
                  <span class="dp-stat-label">Score</span>
                  <span :class="['dp-delta', deltaClass(player.rankedScoreDiff)]">
                    {{ formatSignedCompact(player.rankedScoreDiff) }}
                  </span>
                </div>
              </div>

              <!-- Bottom Row: Total PP + PP Gain Pill -->
              <div class="dp-bottom-row">
                <span class="dp-total-pp">
                  {{ formatPpTotal(player.pp) }}pp
                </span>
                <span :class="['dp-pp-badge', { 'dp-pp-badge--neutral': player.ppDiff < 0.01 }]">
                  {{ formatPpDelta(player.ppDiff) }}
                </span>
              </div>
            </div>
          </div>
        </a>
      </div>

      <!-- Empty / Initializing State -->
      <div v-else class="dp-empty-state pa-5 text-center">
        <v-icon size="32" color="#ffb347" class="mb-2">mdi-calendar-clock</v-icon>
        <div class="subtitle-2 white--text font-weight-bold mb-1">
          {{ error ? 'Unable to load daily stats' : 'idk if this works' }}
        </div>
        <div class="caption grey--text text--lighten-1">
          {{ emptyMessage }}
        </div>
      </div>
    </div>
  </aside>
</template>

<script lang="ts">
import { Component, Vue } from 'vue-property-decorator';
import axios from 'axios';

export interface DailyPlayerEntry {
  id: number;
  username: string;
  avatarUrl: string;
  profileUrl?: string;
  globalRank: number | null;
  globalRankDiff: number;
  countryRank: number;
  countryRankDiff: number;
  accuracy: number;
  accuracyDiff: number;
  rankedScore: number;
  rankedScoreDiff: number;
  pp: number;
  ppDiff: number;
  reason?: string;
}

const PREVIEW_DAILY_PLAYERS: DailyPlayerEntry[] = [
  {
    id: 15271985,
    username: 'AHotDawg',
    avatarUrl: 'https://a.ppy.sh/15271985',
    globalRank: 1385,
    globalRankDiff: 35,
    countryRank: 22,
    countryRankDiff: 2,
    accuracy: 99.18,
    accuracyDiff: 0.04,
    rankedScore: 18420000000,
    rankedScoreDiff: 42500000,
    pp: 9842.5,
    ppDiff: 68.4,
    reason: 'pp_gain',
  },
  {
    id: 8226107,
    username: 'Chiyuu',
    avatarUrl: 'https://a.ppy.sh/8226107',
    globalRank: 2410,
    globalRankDiff: 18,
    countryRank: 34,
    countryRankDiff: 1,
    accuracy: 98.76,
    accuracyDiff: 0.02,
    rankedScore: 14100000000,
    rankedScoreDiff: 19800000,
    pp: 8650.2,
    ppDiff: 31.2,
    reason: 'pp_gain',
  },
  {
    id: 4504101,
    username: 'SampleGainer',
    avatarUrl: 'https://a.ppy.sh/4504101',
    globalRank: 812,
    globalRankDiff: 4,
    countryRank: 9,
    countryRankDiff: 0,
    accuracy: 99.04,
    accuracyDiff: -0.01,
    rankedScore: 22000000000,
    rankedScoreDiff: 8400000,
    pp: 11210.0,
    ppDiff: 12.6,
    reason: 'pp_gain',
  },
  {
    id: 3633477,
    username: 'RankDroppedMY',
    avatarUrl: 'https://a.ppy.sh/3633477',
    globalRank: 1402,
    globalRankDiff: -3,
    countryRank: 23,
    countryRankDiff: -1,
    accuracy: 98.45,
    accuracyDiff: 0,
    rankedScore: 15000000000,
    rankedScoreDiff: 0,
    pp: 9835.1,
    ppDiff: 0,
    reason: 'country_rank_down',
  },
];

@Component
export default class DailyPerformanceSidebar extends Vue {
  players: DailyPlayerEntry[] = [];
  loading = true;
  error = false;
  hasKv = true;

  get emptyMessage(): string {
    if (this.error) {
      return 'Could not reach the daily performance tracker right now.';
    }
    if (!this.hasKv) {
      return 'Daily snapshot tracking requires Cloudflare KV (PP_RECORDS_KV) to persist baselines.';
    }
    return 'Tracking top 50 MY players today (UTC+8). Gains & country rank drops will appear here.';
  }

  async mounted() {
    if (
      this.$route &&
      this.$route.query &&
      (this.$route.query.previewDaily !== undefined || this.$route.query.previewPp !== undefined)
    ) {
      this.players = PREVIEW_DAILY_PLAYERS;
      this.loading = false;
      return;
    }

    await this.loadDailyPerformance();
  }

  private toDailyUrl(baseUrl: string): string {
    const clean = baseUrl.trim().replace(/\/+$/, '');
    if (!clean) return '';
    if (clean.endsWith('/daily')) return clean;
    return `${clean}/daily`;
  }

  async loadDailyPerformance() {
    this.loading = true;
    this.error = false;

    const envDailyUrl = (process.env.VUE_APP_DAILY_PERFORMANCE_URL || '').trim();
    const envBaseUrl = (process.env.VUE_APP_PP_RECORDS_URL || '').trim();
    const configUrl = `${process.env.BASE_URL || '/'}data/pp-records.json`;

    const directUrl = envDailyUrl || this.toDailyUrl(envBaseUrl);
    if (directUrl) {
      try {
        const res = await axios.get(directUrl, { timeout: 10000 });
        const data = res.data || {};
        this.hasKv = data.hasKv !== false;
        this.players = Array.isArray(data.players) ? data.players : [];
        this.loading = false;
        return;
      } catch (_) {
        // Fall through to runtime config
      }
    }

    try {
      const cfgRes = await axios.get(configUrl, { timeout: 10000 });
      const cfg = cfgRes.data || {};
      const runtimeDailyUrl =
        (typeof cfg.dailyApiUrl === 'string' && cfg.dailyApiUrl.trim()) ||
        (typeof cfg.apiUrl === 'string' ? this.toDailyUrl(cfg.apiUrl) : '');

      if (runtimeDailyUrl && runtimeDailyUrl !== directUrl) {
        const liveRes = await axios.get(runtimeDailyUrl, { timeout: 10000 });
        const data = liveRes.data || {};
        this.hasKv = data.hasKv !== false;
        this.players = Array.isArray(data.players) ? data.players : [];
        this.loading = false;
        return;
      }

      this.players = [];
      this.loading = false;
      return;
    } catch (_) {
      this.error = true;
      this.loading = false;
    }
  }

  isRankDownOnly(player: DailyPlayerEntry): boolean {
    return player.ppDiff < 0.01 && player.countryRankDiff < 0;
  }

  deltaClass(val: number): string {
    if (val > 0) return 'dp-delta--pos';
    if (val < 0) return 'dp-delta--neg';
    return 'dp-delta--zero';
  }

  formatInt(val: number | null | undefined): string {
    if (val === null || val === undefined || isNaN(Number(val))) return '?';
    return Math.round(Number(val)).toLocaleString('en-US');
  }

  formatSignedInt(val: number): string {
    const n = Math.round(Number(val) || 0);
    if (n > 0) return `+${n.toLocaleString('en-US')}`;
    if (n < 0) return n.toLocaleString('en-US');
    return '0';
  }

  formatSignedPercent(val: number): string {
    const n = Number(val) || 0;
    if (n > 0) return `+${n.toFixed(2)}%`;
    if (n < 0) return `${n.toFixed(2)}%`;
    return '0.00%';
  }

  formatSignedCompact(val: number): string {
    const n = Number(val) || 0;
    if (n === 0) return '0';
    const sign = n > 0 ? '+' : '-';
    const abs = Math.abs(n);
    if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)}B`;
    if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
    if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
    return `${sign}${Math.round(abs)}`;
  }

  formatPpTotal(pp: number): string {
    return Math.round(Number(pp) || 0).toLocaleString('en-US');
  }

  formatPpDelta(ppDiff: number): string {
    const n = Number(ppDiff) || 0;
    if (n >= 0.01) return `+${n.toFixed(1)}pp`;
    if (n <= -0.01) return `${n.toFixed(1)}pp`;
    return '0pp';
  }

  buildCardTooltip(p: DailyPlayerEntry): string {
    return `${p.username} — MY#${p.countryRank} (${this.formatSignedInt(p.countryRankDiff)}) | Global #${this.formatInt(p.globalRank)} (${this.formatSignedInt(p.globalRankDiff)}) | ${this.formatPpDelta(p.ppDiff)}`;
  }
}
</script>

<style lang="scss" scoped>
.dp-wrapper {
  width: 100%;
  max-width: 350px;
  max-height: 100%;
  display: flex;
  flex-direction: column;
}

.dp-header {
  flex-shrink: 0;
  user-select: none;
}

.dp-title {
  color: #ffcc80;
  letter-spacing: 0.4px;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.75);
}

.dp-panel {
  background: rgba(16, 16, 22, 0.8);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 179, 71, 0.38);
  border-radius: 12px;
  padding: 8px;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.55);
  display: flex;
  flex-direction: column;
  min-height: 0;
  max-height: 100%;
}

.dp-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1 1 auto;
  min-height: 0;
  max-height: 396px;
  overflow-y: auto;
  padding-right: 4px;
}

.dp-list::-webkit-scrollbar {
  width: 5px;
}

.dp-list::-webkit-scrollbar-track {
  background: rgba(255, 255, 255, 0.05);
  border-radius: 4px;
}

.dp-list::-webkit-scrollbar-thumb {
  background: rgba(255, 179, 71, 0.45);
  border-radius: 4px;
}

.dp-list::-webkit-scrollbar-thumb:hover {
  background: #ffb347;
}

/* PLAYER CARD */
.dp-card {
  position: relative;
  display: block;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid rgba(255, 179, 71, 0.28);
  background: linear-gradient(135deg, rgba(26, 24, 34, 0.92) 0%, rgba(18, 18, 25, 0.94) 100%);
  padding: 6px 8px;
  flex-shrink: 0;
  transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}

.dp-card:hover {
  transform: translateY(-1px);
  border-color: #ffb347;
  box-shadow: 0 4px 16px rgba(255, 179, 71, 0.28);
}

.dp-card--rank-down {
  border-color: rgba(248, 113, 113, 0.34);
  background: linear-gradient(135deg, rgba(32, 20, 24, 0.9) 0%, rgba(18, 18, 25, 0.94) 100%);
}

.dp-card--rank-down:hover {
  border-color: rgba(248, 113, 113, 0.78);
  box-shadow: 0 4px 16px rgba(248, 113, 113, 0.22);
}

.dp-card-content {
  display: flex;
  align-items: stretch;
  gap: 10px;
}

/* LEFT COLUMN: PLAYER NAME + AVATAR */
.dp-player-col {
  width: 60px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
}

.dp-player-name {
  width: 100%;
  font-size: 0.68rem;
  font-weight: 700;
  color: #ffffff;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.15;
  margin-bottom: 4px;
}

.dp-avatar-box {
  position: relative;
  width: 44px;
  height: 44px;
  border-radius: 6px;
  overflow: hidden;
  border: 1.5px solid rgba(255, 179, 71, 0.55);
  background: #121218;
  flex-shrink: 0;
}

.dp-card--rank-down .dp-avatar-box {
  border-color: rgba(248, 113, 113, 0.55);
}

.dp-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.dp-country-tag {
  position: absolute;
  top: 2px;
  left: 2px;
  font-size: 0.58rem;
  font-weight: 900;
  line-height: 1;
  padding: 2px 4px;
  border-radius: 4px;
  background: rgba(14, 14, 20, 0.88);
  color: #ffcc80;
  border: 1px solid rgba(255, 179, 71, 0.45);
}

/* RIGHT COLUMN: STATS GRID + PP PILL */
.dp-stats-col {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.dp-stat-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 2px 6px;
}

.dp-stat-item {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.dp-stat-label {
  font-size: 0.58rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.35px;
  color: #9e9eb0;
  line-height: 1.1;
}

.dp-stat-val-group {
  display: flex;
  align-items: baseline;
  gap: 3px;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
}

.dp-stat-current {
  font-size: 0.68rem;
  font-weight: 700;
  color: #e4e4ec;
  line-height: 1.2;
}

.dp-delta {
  font-size: 0.68rem;
  font-weight: 800;
  line-height: 1.2;
  white-space: nowrap;
}

.dp-delta--pos {
  color: #4ade80;
}

.dp-delta--neg {
  color: #f87171;
}

.dp-delta--zero {
  color: #8f8fa3;
}

/* BOTTOM ROW */
.dp-bottom-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-top: 4px;
  padding-top: 4px;
  border-top: 1px solid rgba(255, 255, 255, 0.12);
}

.dp-total-pp {
  font-size: 0.68rem;
  font-weight: 700;
  color: #d6d6e0;
}

.dp-pp-badge {
  font-size: 0.71rem;
  font-weight: 900;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(28, 22, 12, 0.9);
  border: 1px solid rgba(255, 179, 71, 0.65);
  color: #ffcc80;
  line-height: 1.25;
  white-space: nowrap;
}

.dp-pp-badge--neutral {
  background: rgba(34, 24, 28, 0.85);
  border-color: rgba(248, 113, 113, 0.45);
  color: #fca5a5;
}

/* SKELETON LOADING */
.dp-skeleton {
  display: flex;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 179, 71, 0.14);
  animation: dpSkelPulse 1.5s ease-in-out infinite;
}

.dp-skel-left {
  width: 60px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
}

.dp-skel-avatar {
  width: 44px;
  height: 44px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.08);
}

.dp-skel-right {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 6px;
}

.dp-skel-row {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

.dp-skel-line {
  height: 10px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.08);
}

.dp-skel-name {
  width: 56px;
  height: 9px;
}

.dp-skel-stat {
  width: 44%;
}

.dp-skel-score {
  width: 60px;
}

.dp-skel-pp {
  width: 58px;
  background: rgba(255, 179, 71, 0.18);
}

@keyframes dpSkelPulse {
  0%, 100% {
    opacity: 0.55;
  }
  50% {
    opacity: 1;
  }
}

@media (max-width: 1263px) {
  .dp-wrapper {
    max-width: 520px;
    margin: 0 auto;
  }

  .dp-list {
    max-height: 400px;
  }
}
</style>
