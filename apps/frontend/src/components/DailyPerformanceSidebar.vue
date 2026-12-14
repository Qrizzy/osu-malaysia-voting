<template>
  <aside class="dp-wrapper">
    <div class="dp-header d-flex align-center justify-center mb-2">
      <v-icon small color="#ffb347" class="mr-1 flex-shrink-0">mdi-trending-up</v-icon>
      <h2 class="dp-title font-weight-bold mb-0">
        {{ scopeMode === 'yearly' ? 'Yearly Performance' : 'Daily Performance' }}
      </h2>
      <span v-if="scopeMode === 'daily' && dateLabel" class="dp-date-pill ml-2">{{ dateLabel }}</span>
      <button
        type="button"
        class="dp-year-toggle ml-2"
        :class="{ 'dp-year-toggle--active': scopeMode === 'yearly' }"
        :aria-pressed="String(scopeMode === 'yearly')"
        :title="scopeMode === 'yearly' ? 'Switch back to Daily Performance' : `Show ${currentYear} Yearly Performance`"
        @click="toggleScopeMode"
      >
        {{ currentYear }}
      </button>
    </div>

    <div class="dp-panel">
      <!-- Compact Sort Toolbar -->
      <div v-if="!activeLoading && activePlayers.length > 0" class="dp-toolbar">
        <span class="dp-toolbar-label">
          <v-icon x-small color="#ffb347" class="mr-1">mdi-sort</v-icon>
          Sort
        </span>
        <div class="dp-sort-group" role="group" aria-label="Sort daily performance">
          <button
            type="button"
            class="dp-sort-btn"
            :class="{ 'dp-sort-btn--active': sortBy === 'gains' }"
            @click="sortBy = 'gains'"
          >
            Gains
          </button>
          <button
            type="button"
            class="dp-sort-btn"
            :class="{ 'dp-sort-btn--active': sortBy === 'ranks' }"
            @click="sortBy = 'ranks'"
          >
            Ranks
          </button>
          <button
            type="button"
            class="dp-sort-btn"
            :class="{ 'dp-sort-btn--active': sortBy === 'alpha' }"
            @click="sortBy = 'alpha'"
          >
            A–Z
          </button>
        </div>
      </div>

      <!-- Yearly Performance Search Bar -->
      <div
        v-if="scopeMode === 'yearly' && !activeLoading && activePlayers.length > 0"
        class="dp-search-wrap"
      >
        <v-icon x-small color="#ffb347" class="dp-search-icon">mdi-magnify</v-icon>
        <input
          v-model="yearlySearch"
          type="text"
          class="dp-search-input"
          :placeholder="`Search player or #rank (${activePlayers.length})...`"
          aria-label="Search yearly performance players"
        />
        <span v-if="trimmedYearlySearch" class="dp-search-count">
          {{ sortedPlayers.length }}/{{ activePlayers.length }}
        </span>
        <button
          v-if="yearlySearch"
          type="button"
          class="dp-search-clear"
          title="Clear search"
          aria-label="Clear search"
          @click="yearlySearch = ''"
        >
          <v-icon x-small color="#ffcc80">mdi-close</v-icon>
        </button>
      </div>

      <!-- Background Seeding Progress Indicator (first load of new players only) -->
      <div
        v-if="scopeMode === 'yearly' && yearlySeedingRemaining > 0 && !activeLoading"
        class="dp-seed-banner"
      >
        <v-icon x-small color="#ffb347" class="mr-1 dp-spin">mdi-loading</v-icon>
        <span>
          Syncing {{ currentYear }} baselines ({{ activePlayers.length - yearlySeedingRemaining }} / {{ activePlayers.length }})...
        </span>
      </div>

      <!-- Loading Skeletons -->
      <div v-if="activeLoading" class="dp-list">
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

      <!-- Daily / Yearly Performance Player Cards -->
      <div
        v-else-if="sortedPlayers.length > 0"
        :class="['dp-list', { 'dp-list--with-search': scopeMode === 'yearly' }]"
      >
        <a
          v-for="player in sortedPlayers"
          :key="player.id"
          :href="player.profileUrl || `https://osu.ppy.sh/users/${player.id}`"
          target="_blank"
          rel="noopener noreferrer"
          :class="[
            'dp-card text-decoration-none',
            {
              'dp-card--rank-down': isRankDownOnly(player),
              'dp-card--missing': Boolean(player.missingData),
            }
          ]"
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
                <div class="dp-stat-item" :title="player.globalRank ? `Global #${formatInt(player.globalRank)}${hasIntDelta(player.globalRankDiff) ? ' (' + formatSignedInt(player.globalRankDiff) + ')' : ''}` : 'Global Rank'">
                  <span class="dp-stat-label">Global</span>
                  <span class="dp-stat-val-group">
                    <span class="dp-stat-current">#{{ formatInt(player.globalRank) }}</span>
                    <span
                      v-if="hasIntDelta(player.globalRankDiff)"
                      :class="['dp-delta', deltaClass(player.globalRankDiff)]"
                    >
                      {{ formatSignedInt(player.globalRankDiff) }}
                    </span>
                  </span>
                </div>

                <div class="dp-stat-item" :title="`Malaysia #${player.countryRank}${hasIntDelta(player.countryRankDiff) ? ' (' + formatSignedInt(player.countryRankDiff) + ')' : ''}`">
                  <span class="dp-stat-label">MY Rank</span>
                  <span class="dp-stat-val-group">
                    <span class="dp-stat-current">#{{ player.countryRank }}</span>
                    <span
                      v-if="hasIntDelta(player.countryRankDiff)"
                      :class="['dp-delta', deltaClass(player.countryRankDiff)]"
                    >
                      {{ formatSignedInt(player.countryRankDiff) }}
                    </span>
                  </span>
                </div>

                <div class="dp-stat-item" :title="`Accuracy: ${formatAcc(player.accuracy)}${hasAccDelta(player.accuracyDiff) ? ' (' + formatSignedPercent(player.accuracyDiff) + ')' : ''}`">
                  <span class="dp-stat-label">Acc</span>
                  <span class="dp-stat-val-group">
                    <span class="dp-stat-current">{{ formatAcc(player.accuracy) }}</span>
                    <span
                      v-if="hasAccDelta(player.accuracyDiff)"
                      :class="['dp-delta', deltaClass(player.accuracyDiff)]"
                    >
                      {{ formatSignedPercent(player.accuracyDiff) }}
                    </span>
                  </span>
                </div>

                <div class="dp-stat-item" :title="`Ranked Score: ${formatInt(player.rankedScore)}${hasIntDelta(player.rankedScoreDiff) ? ' (' + formatSignedInt(player.rankedScoreDiff) + ')' : ''}`">
                  <span class="dp-stat-label">Score</span>
                  <span class="dp-stat-val-group">
                    <span class="dp-stat-current">{{ formatCompact(player.rankedScore) }}</span>
                    <span
                      v-if="hasIntDelta(player.rankedScoreDiff)"
                      :class="['dp-delta', deltaClass(player.rankedScoreDiff)]"
                    >
                      {{ formatSignedCompact(player.rankedScoreDiff) }}
                    </span>
                  </span>
                </div>
              </div>

              <!-- Bottom Row: Old PP -> New PP + PP Gain Pill / Warning Flag -->
              <div class="dp-bottom-row">
                <span
                  class="dp-total-pp"
                  :title="
                    player.missingData
                      ? (player.warningText || 'Missing historical baseline data')
                      : hasPpDelta(player.ppDiff)
                        ? `PP: ${formatPpExact(oldPp(player))} → ${formatPpExact(player.pp)}pp`
                        : `PP: ${formatPpExact(player.pp)}pp`
                  "
                >
                  <template v-if="!player.missingData && hasPpDelta(player.ppDiff) && formatPpTotal(oldPp(player)) !== formatPpTotal(player.pp)">
                    <span class="dp-old-pp">{{ formatPpTotal(oldPp(player)) }}</span>
                    <span class="dp-pp-arrow">→</span>
                  </template>
                  <span class="dp-new-pp">{{ formatPpTotal(player.pp) }}pp</span>
                </span>

                <div class="dp-bottom-badges">
                  <span
                    v-if="player.missingData"
                    class="dp-warn-badge dp-warn-badge--missing"
                    :title="player.warningText || 'Missing historical baseline data'"
                  >
                    <v-icon x-small color="#fca5a5" class="mr-1">mdi-alert-outline</v-icon>
                    Missing data
                  </span>
                  <template v-else>
                    <span
                      v-if="player.dataWarning === 'approx'"
                      class="dp-warn-flag"
                      :title="player.warningText || 'Approximate baseline date'"
                    >
                      <v-icon x-small color="#ffb347">mdi-alert-outline</v-icon>
                    </span>
                    <span
                      v-if="hasPpDelta(player.ppDiff)"
                      :class="['dp-pp-badge', { 'dp-pp-badge--neutral': player.ppDiff < 0 }]"
                    >
                      {{ formatPpDelta(player.ppDiff) }}
                    </span>
                  </template>
                </div>
              </div>
            </div>
          </div>
        </a>
      </div>

      <!-- Filtered Search Empty State -->
      <div
        v-else-if="scopeMode === 'yearly' && activePlayers.length > 0 && trimmedYearlySearch"
        class="dp-empty-state pa-4 text-center"
      >
        <v-icon size="28" color="#ffb347" class="mb-2">mdi-account-search-outline</v-icon>
        <div class="subtitle-2 white--text font-weight-bold mb-1">
          No players match "{{ trimmedYearlySearch }}"
        </div>
        <button
          type="button"
          class="dp-clear-search-btn mt-2"
          @click="yearlySearch = ''"
        >
          Clear search
        </button>
      </div>

      <!-- Empty / Initializing State -->
      <div v-else class="dp-empty-state pa-5 text-center">
        <v-icon size="32" color="#ffb347" class="mb-2">mdi-calendar-clock</v-icon>
        <div class="subtitle-2 white--text font-weight-bold mb-1">
          {{ activeError ? (scopeMode === 'yearly' ? 'Unable to load yearly stats' : 'Unable to load daily stats') : (scopeMode === 'yearly' ? `No ${currentYear} yearly data yet` : 'idk if this works') }}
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
  missingData?: boolean;
  dataWarning?: 'missing' | 'approx' | null;
  warningText?: string | null;
  baselineDate?: string | null;
  baselineSource?: string | null;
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

const PREVIEW_YEARLY_PLAYERS: DailyPlayerEntry[] = [
  {
    id: 15271985,
    username: 'AHotDawg',
    avatarUrl: 'https://a.ppy.sh/15271985',
    globalRank: 1385,
    globalRankDiff: 1284,
    countryRank: 22,
    countryRankDiff: 0,
    accuracy: 99.18,
    accuracyDiff: 1.15,
    rankedScore: 18420000000,
    rankedScoreDiff: 4120000000,
    pp: 12287.0,
    ppDiff: 414.0,
    missingData: false,
    dataWarning: null,
    warningText: 'Baseline from osu!track (30/12/2025; MY rank history unavailable).',
    baselineDate: '2025-12-30',
    baselineSource: 'osutrack',
  },
  {
    id: 8226107,
    username: 'Chiyuu',
    avatarUrl: 'https://a.ppy.sh/8226107',
    globalRank: 2410,
    globalRankDiff: 612,
    countryRank: 34,
    countryRankDiff: 0,
    accuracy: 98.76,
    accuracyDiff: 0.34,
    rankedScore: 14100000000,
    rankedScoreDiff: 1850000000,
    pp: 10940.5,
    ppDiff: 285.4,
    missingData: false,
    dataWarning: 'approx',
    warningText: 'Approximate baseline: closest osu!track snapshot is from 14/02/2026 (no historical MY rank).',
    baselineDate: '2026-02-14',
    baselineSource: 'osutrack',
  },
  {
    id: 4504101,
    username: 'SampleGainer',
    avatarUrl: 'https://a.ppy.sh/4504101',
    globalRank: 812,
    globalRankDiff: -120,
    countryRank: 9,
    countryRankDiff: 0,
    accuracy: 99.04,
    accuracyDiff: -0.08,
    rankedScore: 22000000000,
    rankedScoreDiff: 620000000,
    pp: 13120.0,
    ppDiff: -42.5,
    missingData: false,
    dataWarning: null,
    warningText: 'Baseline from osu!track (02/01/2026; MY rank history unavailable).',
    baselineDate: '2026-01-02',
    baselineSource: 'osutrack',
  },
  {
    id: 3633477,
    username: 'NoTrackMY',
    avatarUrl: 'https://a.ppy.sh/3633477',
    globalRank: 1402,
    globalRankDiff: 0,
    countryRank: 23,
    countryRankDiff: 0,
    accuracy: 98.45,
    accuracyDiff: 0,
    rankedScore: 15000000000,
    rankedScoreDiff: 0,
    pp: 11835.1,
    ppDiff: 0,
    missingData: true,
    dataWarning: 'missing',
    warningText: 'No late-2025 / early-2026 osu!track data found for this player.',
    baselineDate: null,
    baselineSource: 'osutrack_none',
  },
];

@Component
class DailyPerformanceSidebar extends Vue {
  scopeMode: 'daily' | 'yearly' = 'daily';
  currentYear = String(new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCFullYear());

  players: DailyPlayerEntry[] = [];
  loading = true;
  error = false;
  hasKv = true;
  reportDate = '';
  reportToDate = '';
  reportMode = '';

  yearlyPlayers: DailyPlayerEntry[] = [];
  yearlyLoading = false;
  yearlyLoaded = false;
  yearlyError = false;
  yearlyNeedsDeploy = false;
  yearlySeedingRemaining = 0;
  yearlySearch = '';

  sortBy: 'gains' | 'ranks' | 'alpha' = 'gains';

  get trimmedYearlySearch(): string {
    return (this.yearlySearch || '').trim();
  }

  get activePlayers(): DailyPlayerEntry[] {
    return this.scopeMode === 'yearly' ? this.yearlyPlayers : this.players;
  }

  get activeLoading(): boolean {
    return this.scopeMode === 'yearly' ? this.yearlyLoading : this.loading;
  }

  get activeError(): boolean {
    return this.scopeMode === 'yearly' ? this.yearlyError : this.error;
  }

  get sortedPlayers(): DailyPlayerEntry[] {
    let list = [...this.activePlayers];

    if (this.scopeMode === 'yearly' && this.trimmedYearlySearch) {
      const q = this.trimmedYearlySearch.toLowerCase();
      const rankQuery = q.startsWith('#') ? q.slice(1).trim() : '';
      list = list.filter((p) => {
        if (rankQuery && /^\d+$/.test(rankQuery)) {
          return String(p.countryRank) === rankQuery;
        }
        return (p.username || '').toLowerCase().includes(q);
      });
    }
    if (this.sortBy === 'ranks') {
      list.sort((a, b) => a.countryRank - b.countryRank);
      return list;
    }
    if (this.sortBy === 'alpha') {
      list.sort((a, b) =>
        (a.username || '').localeCompare(b.username || '', undefined, { sensitivity: 'base' })
      );
      return list;
    }

    if (this.scopeMode === 'yearly') {
      // Yearly gains: valid baseline players first by highest ppDiff desc; missing-data players after by MY rank
      list.sort((a, b) => {
        if (Boolean(a.missingData) !== Boolean(b.missingData)) {
          return a.missingData ? 1 : -1;
        }
        if (!a.missingData && b.ppDiff !== a.ppDiff) return b.ppDiff - a.ppDiff;
        return a.countryRank - b.countryRank;
      });
      return list;
    }

    // Daily gains: PP gainers highest first, then country-rank-down players by MY rank
    list.sort((a, b) => {
      const aGained = a.ppDiff >= 0.01 ? 1 : 0;
      const bGained = b.ppDiff >= 0.01 ? 1 : 0;
      if (aGained !== bGained) return bGained - aGained;
      if (aGained && bGained && b.ppDiff !== a.ppDiff) return b.ppDiff - a.ppDiff;
      return a.countryRank - b.countryRank;
    });
    return list;
  }

  private formatDayMonth(isoDate: string): string {
    const match = (isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return isoDate;
    return `${match[3]}/${match[2]}`;
  }

  get dateLabel(): string {
    if (!this.reportDate) return '';
    const from = this.formatDayMonth(this.reportDate);
    if (this.reportMode === 'midnight_summary' && this.reportToDate) {
      return `${from} → ${this.formatDayMonth(this.reportToDate)}`;
    }
    return from;
  }

  get emptyMessage(): string {
    if (this.scopeMode === 'yearly') {
      if (this.yearlyNeedsDeploy) {
        return 'Redeploy the Cloudflare Worker (npx wrangler deploy) to activate /yearly osu!track baselines.';
      }
      if (this.yearlyError) {
        return 'Could not reach the yearly performance tracker right now.';
      }
      return `Tracking ${this.currentYear} yearly progress for top 150 MY players.`;
    }
    if (this.error) {
      return 'Could not reach the daily performance tracker right now.';
    }
    if (!this.hasKv) {
      return 'Daily snapshot tracking requires Cloudflare KV (PP_RECORDS_KV) to persist baselines.';
    }
    if (this.reportMode === 'midnight_summary') {
      return 'No top 50 MY PP gains or rank drops recorded for this day. Updates daily at 12:00 AM MYT.';
    }
    return 'Tracking top 50 MY players. Full daily report updates every 12:00 AM MYT.';
  }

  async mounted() {
    if (
      this.$route &&
      this.$route.query &&
      (this.$route.query.previewDaily !== undefined || this.$route.query.previewPp !== undefined)
    ) {
      this.players = PREVIEW_DAILY_PLAYERS;
      this.yearlyPlayers = PREVIEW_YEARLY_PLAYERS;
      this.yearlyLoaded = true;
      this.currentYear = '2026';
      this.reportDate = '2026-12-13';
      this.reportToDate = '2026-12-14';
      this.reportMode = 'midnight_summary';
      this.loading = false;
      return;
    }

    await this.loadDailyPerformance();
  }

  async toggleScopeMode() {
    this.scopeMode = this.scopeMode === 'yearly' ? 'daily' : 'yearly';
    if (this.scopeMode === 'yearly' && !this.yearlyLoaded && !this.yearlyLoading) {
      await this.loadYearlyPerformance();
    }
  }

  private toEndpointUrl(baseUrl: string, suffix: string): string {
    const clean = baseUrl.trim().replace(/\/+$/, '');
    if (!clean) return '';
    if (clean.endsWith(suffix)) return clean;
    const stripped = clean.replace(/\/(daily|yearly|views)$/, '');
    return `${stripped}${suffix}`;
  }

  private async resolveYearlyUrl(): Promise<string> {
    const envSpecific = (process.env.VUE_APP_YEARLY_PERFORMANCE_URL || '').trim();
    if (envSpecific) return envSpecific;

    const envBase = (process.env.VUE_APP_PP_RECORDS_URL || '').trim();
    if (envBase) return this.toEndpointUrl(envBase, '/yearly');

    try {
      const configUrl = `${process.env.BASE_URL || '/'}data/pp-records.json`;
      const cfgRes = await axios.get(configUrl, { timeout: 10000 });
      const cfg = cfgRes.data || {};
      if (typeof cfg.yearlyApiUrl === 'string' && cfg.yearlyApiUrl.trim()) {
        return cfg.yearlyApiUrl.trim();
      }
      if (typeof cfg.apiUrl === 'string' && cfg.apiUrl.trim()) {
        return this.toEndpointUrl(cfg.apiUrl, '/yearly');
      }
    } catch (_) {
      // Ignore runtime config failure
    }
    return '';
  }

  async loadYearlyPerformance() {
    this.yearlyLoading = true;
    this.yearlyError = false;
    this.yearlyNeedsDeploy = false;

    const yearlyUrl = await this.resolveYearlyUrl();

    if (!yearlyUrl) {
      this.yearlyPlayers = [];
      this.yearlyLoading = false;
      return;
    }

    try {
      let res = await axios.get(yearlyUrl, { timeout: 25000 });
      let data = res.data || {};

      // Bypass stale browser HTTP cache if an old pre-deploy response was cached
      if (!Array.isArray(data.players)) {
        const sep = yearlyUrl.includes('?') ? '&' : '?';
        res = await axios.get(`${yearlyUrl}${sep}_=${Date.now()}`, { timeout: 25000 });
        data = res.data || {};
      }

      if (!Array.isArray(data.players)) {
        this.yearlyNeedsDeploy = true;
        this.yearlyPlayers = [];
        this.yearlyLoading = false;
        return;
      }

      if (typeof data.year === 'string' && /^\d{4}$/.test(data.year)) {
        this.currentYear = data.year;
      }
      this.yearlyPlayers = data.players;
      this.yearlySeedingRemaining = Math.max(0, Number(data.seedingRemaining) || 0);
      this.yearlyLoaded = true;
      this.yearlyLoading = false;

      // Finish multi-pass KV seeding for up to 150 players cleanly without blocking initial paint
      let remaining = this.yearlySeedingRemaining;
      let attempts = 0;
      while (remaining > 0 && attempts < 5) {
        attempts++;
        try {
          const sep = yearlyUrl.includes('?') ? '&' : '?';
          const nextRes = await axios.get(`${yearlyUrl}${sep}_=${Date.now()}`, { timeout: 25000 });
          const nextData = nextRes.data || {};
          if (Array.isArray(nextData.players)) {
            this.yearlyPlayers = nextData.players;
          }
          const nextRemaining = Math.max(0, Number(nextData.seedingRemaining) || 0);
          this.yearlySeedingRemaining = nextRemaining;
          if (nextRemaining >= remaining) {
            // Avoid looping if osu!track temporarily couldn't seed remaining players
            break;
          }
          remaining = nextRemaining;
        } catch (_) {
          this.yearlySeedingRemaining = 0;
          break;
        }
      }
    } catch (_) {
      this.yearlyError = true;
      this.yearlyLoading = false;
    }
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
        this.reportDate = typeof data.date === 'string' ? data.date : '';
        this.reportToDate = typeof data.toDate === 'string' ? data.toDate : '';
        this.reportMode = typeof data.mode === 'string' ? data.mode : '';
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
        this.reportDate = typeof data.date === 'string' ? data.date : '';
        this.reportToDate = typeof data.toDate === 'string' ? data.toDate : '';
        this.reportMode = typeof data.mode === 'string' ? data.mode : '';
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
    return !player.missingData && player.ppDiff < 0.01 && player.countryRankDiff < 0;
  }

  hasIntDelta(val: number): boolean {
    return Math.round(Number(val) || 0) !== 0;
  }

  hasAccDelta(val: number): boolean {
    return Math.abs(Number(val) || 0) >= 0.005;
  }

  hasPpDelta(val: number): boolean {
    return Math.abs(Number(val) || 0) >= 0.01;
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

  formatAcc(val: number): string {
    return `${(Number(val) || 0).toFixed(2)}%`;
  }

  formatSignedPercent(val: number): string {
    const n = Number(val) || 0;
    if (n > 0) return `+${n.toFixed(2)}%`;
    if (n < 0) return `${n.toFixed(2)}%`;
    return '0.00%';
  }

  oldPp(player: DailyPlayerEntry): number {
    return Math.max(0, Number(player.pp || 0) - Number(player.ppDiff || 0));
  }

  formatCompact(val: number): string {
    const abs = Math.abs(Number(val) || 0);
    if (abs >= 1_000_000_000) return `${(abs / 1_000_000_000).toFixed(1)}B`;
    if (abs >= 1_000_000) return `${(abs / 1_000_000).toFixed(1)}M`;
    if (abs >= 1_000) return `${(abs / 1_000).toFixed(1)}K`;
    return `${Math.round(abs)}`;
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

  formatPpExact(pp: number): string {
    return (Number(pp) || 0).toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  }

  formatPpDelta(ppDiff: number): string {
    const n = Number(ppDiff) || 0;
    const abs = Math.abs(n);
    const decimals = abs < 0.1 ? 2 : 1;
    if (n >= 0.01) return `+${n.toFixed(decimals)}pp`;
    if (n <= -0.01) return `${n.toFixed(decimals)}pp`;
    return '';
  }

  buildCardTooltip(p: DailyPlayerEntry): string {
    if (p.missingData) {
      return `${p.username} — MY#${p.countryRank} | ${p.warningText || 'Missing historical baseline data'}`;
    }
    const parts = [
      `${p.username} — MY#${p.countryRank}${this.hasIntDelta(p.countryRankDiff) ? ' (' + this.formatSignedInt(p.countryRankDiff) + ')' : ''}`,
      `Global #${this.formatInt(p.globalRank)}${this.hasIntDelta(p.globalRankDiff) ? ' (' + this.formatSignedInt(p.globalRankDiff) + ')' : ''}`,
    ];
    if (this.hasPpDelta(p.ppDiff)) {
      parts.push(this.formatPpDelta(p.ppDiff));
    }
    if (p.warningText) {
      parts.push(p.warningText);
    }
    return parts.join(' | ');
  }
}

export default DailyPerformanceSidebar;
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
  font-size: 0.9rem;
  line-height: 1.3;
  color: #ffcc80;
  letter-spacing: 0.25px;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.75);
  white-space: nowrap;
}

.dp-date-pill {
  font-size: 0.64rem;
  font-weight: 700;
  color: #ffcc80;
  background: rgba(28, 22, 12, 0.88);
  border: 1px solid rgba(255, 179, 71, 0.4);
  border-radius: 999px;
  padding: 1px 6px;
  line-height: 1.4;
  white-space: nowrap;
}

.dp-year-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.68rem;
  font-weight: 800;
  color: #9e9eb0;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 5px;
  padding: 2px 7px;
  line-height: 1.3;
  cursor: pointer;
  outline: none;
  flex-shrink: 0;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.07), 0 1px 3px rgba(0, 0, 0, 0.45);
  transition: background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease, transform 0.12s ease;
}

.dp-year-toggle:hover {
  color: #ffcc80;
  border-color: #ffb347;
  background: rgba(28, 22, 12, 0.88);
}

.dp-year-toggle:active {
  transform: translateY(1px);
}

.dp-year-toggle--active {
  background: #ffb347;
  border-color: #ffb347;
  color: #1a1a1a;
  box-shadow: 0 0 10px rgba(255, 179, 71, 0.42);
}

.dp-year-toggle--active:hover {
  background: #ff9f1c;
  border-color: #ff9f1c;
  color: #1a1a1a;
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

.dp-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 6px;
  flex-shrink: 0;
}

.dp-toolbar-label {
  display: inline-flex;
  align-items: center;
  font-size: 0.68rem;
  font-weight: 700;
  color: #b4b6c4;
}

.dp-sort-group {
  display: inline-flex;
  align-items: center;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 179, 71, 0.28);
  border-radius: 6px;
  padding: 2px;
  gap: 2px;
}

.dp-sort-btn {
  padding: 2px 8px;
  border-radius: 4px;
  border: none;
  background: transparent;
  color: #c8cad6;
  font-size: 0.68rem;
  font-weight: 700;
  cursor: pointer;
  outline: none;
  transition: all 0.15s ease;
}

.dp-sort-btn:hover {
  color: #ffffff;
}

.dp-sort-btn--active {
  background: #ffb347;
  color: #1a1a1a;
}

.dp-sort-btn--active:hover {
  color: #1a1a1a;
}

/* YEARLY SEARCH BAR & SEEDING INDICATOR */
.dp-search-wrap {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 3px 7px;
  margin-bottom: 6px;
  border-radius: 6px;
  background: rgba(12, 12, 18, 0.85);
  border: 1px solid rgba(255, 179, 71, 0.28);
  flex-shrink: 0;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.dp-search-wrap:focus-within {
  border-color: #ffb347;
  box-shadow: 0 0 0 1px rgba(255, 179, 71, 0.22);
}

.dp-search-icon {
  flex-shrink: 0;
}

.dp-search-input {
  flex: 1 1 auto;
  min-width: 0;
  background: transparent;
  border: none;
  outline: none;
  color: #f3f4f6;
  font-size: 0.7rem;
  font-weight: 600;
  line-height: 1.3;
}

.dp-search-input::placeholder {
  color: #8f8fa3;
}

.dp-search-count {
  font-size: 0.62rem;
  font-weight: 700;
  color: #ffcc80;
  white-space: nowrap;
  flex-shrink: 0;
}

.dp-search-clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 4px;
  border: none;
  background: rgba(255, 179, 71, 0.16);
  cursor: pointer;
  outline: none;
  flex-shrink: 0;
}

.dp-search-clear:hover {
  background: rgba(255, 179, 71, 0.32);
}

.dp-clear-search-btn {
  padding: 4px 12px;
  border-radius: 6px;
  border: none;
  background: #ffb347;
  color: #1a1a1a;
  font-size: 0.72rem;
  font-weight: 800;
  cursor: pointer;
  outline: none;
}

.dp-clear-search-btn:hover {
  background: #ff9f1c;
}

.dp-seed-banner {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.66rem;
  font-weight: 700;
  color: #ffcc80;
  background: rgba(42, 30, 12, 0.75);
  border: 1px solid rgba(255, 179, 71, 0.35);
  border-radius: 6px;
  padding: 3px 8px;
  margin-bottom: 6px;
  flex-shrink: 0;
}

.dp-spin {
  animation: dpSpin 1s linear infinite;
}

@keyframes dpSpin {
  100% {
    transform: rotate(360deg);
  }
}

.dp-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1 1 auto;
  min-height: 0;
  max-height: 368px;
  overflow-y: auto;
  padding-right: 4px;
}

.dp-list--with-search {
  max-height: 337px;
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

.dp-card--missing {
  border-color: rgba(251, 146, 60, 0.34);
  background: linear-gradient(135deg, rgba(28, 22, 22, 0.9) 0%, rgba(18, 18, 25, 0.94) 100%);
}

.dp-card--missing:hover {
  border-color: rgba(251, 146, 60, 0.78);
  box-shadow: 0 4px 16px rgba(251, 146, 60, 0.2);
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
  justify-content: center;
  gap: 3px;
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
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  font-size: 0.68rem;
  font-weight: 700;
  color: #d6d6e0;
  white-space: nowrap;
}

.dp-old-pp {
  color: #9e9eb0;
  font-weight: 600;
}

.dp-pp-arrow {
  color: #ffb347;
  font-size: 0.66rem;
}

.dp-new-pp {
  color: #ffffff;
  font-weight: 700;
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

.dp-bottom-badges {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.dp-warn-badge {
  display: inline-flex;
  align-items: center;
  font-size: 0.64rem;
  font-weight: 800;
  padding: 1px 6px;
  border-radius: 4px;
  line-height: 1.25;
  white-space: nowrap;
}

.dp-warn-badge--missing {
  background: rgba(48, 22, 22, 0.88);
  border: 1px solid rgba(248, 113, 113, 0.52);
  color: #fca5a5;
}

.dp-warn-flag {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 1px 3px;
  border-radius: 4px;
  background: rgba(42, 30, 12, 0.85);
  border: 1px solid rgba(255, 179, 71, 0.55);
  line-height: 1;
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
  justify-content: center;
  gap: 3px;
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
