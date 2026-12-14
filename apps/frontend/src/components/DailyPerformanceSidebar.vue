<template>
  <aside class="dp-wrapper">
    <div class="dp-panel">
      <!-- Integrated Material Card Header -->
      <div class="dp-header">
        <div class="dp-header-left">
          <v-icon small color="#ffb347" class="mr-2 flex-shrink-0">mdi-trending-up</v-icon>
          <h2 class="dp-title mb-0">
            {{ scopeMode === 'yearly' ? 'Yearly Performance' : 'Daily Performance' }}
          </h2>
          <span v-if="scopeMode === 'daily' && dateLabel" class="dp-date-text ml-2">{{ dateLabel }}</span>
        </div>
        <button
          type="button"
          class="dp-year-toggle"
          :class="{ 'dp-year-toggle--active': scopeMode === 'yearly' }"
          :aria-pressed="String(scopeMode === 'yearly')"
          :title="scopeMode === 'yearly' ? 'Switch back to Daily Performance' : `Show ${currentYear} Yearly Performance`"
          @click="toggleScopeMode"
        >
          {{ currentYear }}
        </button>
      </div>

      <!-- Flat Material Sort Strip (matching Past.vue tabs) -->
      <div v-if="!activeLoading && activePlayers.length > 0" class="dp-toolbar">
        <span class="dp-toolbar-label">Sort</span>
        <div class="dp-sort-group" role="group" aria-label="Sort performance">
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
        <span v-if="trimmedYearlySearch || isRankRangeFiltered" class="dp-search-count">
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

      <!-- Yearly MY Rank Range Slider (1 - 150) -->
      <div
        v-if="scopeMode === 'yearly' && !activeLoading && activePlayers.length > 0"
        class="dp-range-wrap"
      >
        <span
          class="dp-range-label"
          :class="{ 'dp-range-label--active': isRankRangeFiltered }"
          :title="`Filter Malaysia rank #${yearlyRankRange[0]} to #${yearlyRankRange[1]}`"
        >
          #{{ yearlyRankRange[0] }}–#{{ yearlyRankRange[1] }}
        </span>
        <v-range-slider
          v-model="yearlyRankRange"
          :min="1"
          :max="yearlyMaxRank"
          :step="1"
          dense
          hide-details
          color="#ffb347"
          track-color="rgba(255, 255, 255, 0.16)"
          class="dp-range-slider"
          aria-label="Filter Malaysia rank range"
        ></v-range-slider>
        <button
          v-if="isRankRangeFiltered"
          type="button"
          class="dp-search-clear"
          title="Reset rank range (1–150)"
          aria-label="Reset rank range"
          @click="resetRankRange"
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
              'dp-card--has-cover': Boolean(player.coverUrl),
            }
          ]"
          :title="buildCardTooltip(player)"
        >
          <!-- Player Profile Cover Background (85% dim, no blur) -->
          <div
            v-if="player.coverUrl"
            class="dp-row-bg"
            :style="{ backgroundImage: `url(${player.coverUrl})` }"
          ></div>
          <div
            v-if="player.coverUrl"
            class="dp-row-overlay"
          ></div>

          <div class="dp-card-content">
            <!-- Left Column: Player Name + Square Avatar -->
            <div class="dp-player-col">
              <span
                :class="['dp-player-name', { 'dp-player-name--wrap': isMultiWord(player.username) }]"
                :title="player.username"
              >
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

      <!-- Filtered Search / Range Empty State -->
      <div
        v-else-if="scopeMode === 'yearly' && activePlayers.length > 0 && (trimmedYearlySearch || isRankRangeFiltered)"
        class="dp-empty-state pa-4 text-center"
      >
        <v-icon size="28" color="#ffb347" class="mb-2">mdi-account-search-outline</v-icon>
        <div class="subtitle-2 white--text font-weight-bold mb-1">
          {{
            trimmedYearlySearch
              ? `No players match "${trimmedYearlySearch}"`
              : `No players in MY #${yearlyRankRange[0]}–#${yearlyRankRange[1]}`
          }}
        </div>
        <button
          type="button"
          class="dp-clear-search-btn mt-2"
          @click="resetYearlyFilters"
        >
          Reset filters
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
  coverUrl?: string;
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
    coverUrl: 'https://osu.ppy.sh/images/headers/profile-covers/c1.jpg',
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
    coverUrl: 'https://osu.ppy.sh/images/headers/profile-covers/c2.jpg',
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
    coverUrl: 'https://osu.ppy.sh/images/headers/profile-covers/c3.jpg',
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
    coverUrl: 'https://osu.ppy.sh/images/headers/profile-covers/c4.jpg',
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
    coverUrl: 'https://osu.ppy.sh/images/headers/profile-covers/c1.jpg',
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
    username: 'Inugami Korone',
    avatarUrl: 'https://a.ppy.sh/8226107',
    coverUrl: 'https://osu.ppy.sh/images/headers/profile-covers/c2.jpg',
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
    coverUrl: 'https://osu.ppy.sh/images/headers/profile-covers/c3.jpg',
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
    username: 'Curren Bouquet',
    avatarUrl: 'https://a.ppy.sh/3633477',
    coverUrl: 'https://osu.ppy.sh/images/headers/profile-covers/c4.jpg',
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
  yearlyRankRange: [number, number] = [1, 150];

  sortBy: 'gains' | 'ranks' | 'alpha' = 'gains';

  get yearlyMaxRank(): number {
    const highest = this.yearlyPlayers.reduce(
      (max, p) => Math.max(max, Number(p.countryRank) || 0),
      150
    );
    return Math.max(150, highest);
  }

  get isRankRangeFiltered(): boolean {
    return this.yearlyRankRange[0] > 1 || this.yearlyRankRange[1] < this.yearlyMaxRank;
  }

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

    if (this.scopeMode === 'yearly') {
      const [minRank, maxRank] = this.yearlyRankRange;
      if (minRank > 1 || maxRank < this.yearlyMaxRank) {
        list = list.filter((p) => p.countryRank >= minRank && p.countryRank <= maxRank);
      }

      if (this.trimmedYearlySearch) {
        const q = this.trimmedYearlySearch.toLowerCase();
        const rankQuery = q.startsWith('#') ? q.slice(1).trim() : '';
        list = list.filter((p) => {
          if (rankQuery && /^\d+$/.test(rankQuery)) {
            return String(p.countryRank) === rankQuery;
          }
          return (p.username || '').toLowerCase().includes(q);
        });
      }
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

  resetRankRange() {
    this.yearlyRankRange = [1, this.yearlyMaxRank];
  }

  resetYearlyFilters() {
    this.yearlySearch = '';
    this.resetRankRange();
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

      // Bypass stale browser HTTP cache if an old pre-deploy response (or coverVersion < 2) was cached
      const needsFresh =
        !Array.isArray(data.players) ||
        Number(data.coverVersion || 0) < 2;
      if (needsFresh) {
        const sep = yearlyUrl.includes('?') ? '&' : '?';
        res = await axios.get(`${yearlyUrl}${sep}cv=2&_=${Date.now()}`, { timeout: 25000 });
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
        let liveRes = await axios.get(runtimeDailyUrl, { timeout: 10000 });
        let data = liveRes.data || {};
        if (Number(data.coverVersion || 0) < 2) {
          try {
            const sep = runtimeDailyUrl.includes('?') ? '&' : '?';
            liveRes = await axios.get(`${runtimeDailyUrl}${sep}cv=2`, { timeout: 10000 });
            if (liveRes.data && Array.isArray(liveRes.data.players)) {
              data = liveRes.data;
            }
          } catch (_) {
            // Keep initial response
          }
        }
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

  isMultiWord(name: string): boolean {
    return /\s/.test((name || '').trim());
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

.dp-panel {
  background: #1e1e1e;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 4px;
  box-shadow: 0 3px 12px rgba(0, 0, 0, 0.48);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  min-height: 0;
  max-height: 100%;
}

.dp-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 10px 0 12px;
  height: 38px;
  background: #272727;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  flex-shrink: 0;
  user-select: none;
}

.dp-header-left {
  display: flex;
  align-items: center;
  min-width: 0;
  overflow: hidden;
}

.dp-title {
  font-size: 0.88rem;
  font-weight: 500;
  line-height: 1.3;
  color: #ffffff;
  letter-spacing: 0.15px;
  white-space: nowrap;
}

.dp-date-text {
  font-size: 0.68rem;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.52);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.dp-year-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.7rem;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.56);
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 4px;
  padding: 2px 8px;
  line-height: 1.35;
  cursor: pointer;
  outline: none;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.dp-year-toggle:hover {
  color: #ffcc80;
  border-color: #ffb347;
  background: rgba(255, 179, 71, 0.1);
}

.dp-year-toggle--active {
  background: #ffb347;
  border-color: #ffb347;
  color: #1a1a1a;
  font-weight: 700;
}

.dp-year-toggle--active:hover {
  background: #ff9f1c;
  border-color: #ff9f1c;
  color: #1a1a1a;
}

/* FLAT MATERIAL SORT STRIP */
.dp-toolbar {
  display: flex;
  align-items: stretch;
  justify-content: space-between;
  height: 32px;
  padding: 0 8px 0 12px;
  background: #222222;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  flex-shrink: 0;
}

.dp-toolbar-label {
  display: inline-flex;
  align-items: center;
  font-size: 0.7rem;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.5);
  text-transform: uppercase;
  letter-spacing: 0.6px;
}

.dp-sort-group {
  display: inline-flex;
  align-items: stretch;
  gap: 2px;
}

.dp-sort-btn {
  display: inline-flex;
  align-items: center;
  padding: 0 9px;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: rgba(255, 255, 255, 0.64);
  font-size: 0.72rem;
  font-weight: 500;
  cursor: pointer;
  outline: none;
  transition: color 0.15s ease, border-color 0.15s ease, background-color 0.15s ease;
}

.dp-sort-btn:hover {
  color: #ffffff;
  background: rgba(255, 255, 255, 0.04);
}

.dp-sort-btn--active {
  color: #ffb347;
  border-bottom-color: #ffb347;
}

.dp-sort-btn--active:hover {
  color: #ffcc80;
}

/* FLUSH SEARCH BAR & SEEDING STRIP */
.dp-search-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 10px 0 12px;
  background: #191919;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  flex-shrink: 0;
  transition: border-color 0.15s ease;
}

.dp-search-wrap:focus-within {
  border-bottom-color: #ffb347;
}

.dp-search-icon {
  flex-shrink: 0;
  opacity: 0.8;
}

.dp-search-input {
  flex: 1 1 auto;
  min-width: 0;
  background: transparent;
  border: none;
  outline: none;
  color: #ffffff;
  font-size: 0.75rem;
  font-weight: 400;
  line-height: 1.3;
}

.dp-search-input::placeholder {
  color: rgba(255, 255, 255, 0.42);
}

.dp-search-count {
  font-size: 0.68rem;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.56);
  white-space: nowrap;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.dp-search-clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: none;
  background: transparent;
  cursor: pointer;
  outline: none;
  flex-shrink: 0;
}

.dp-search-clear:hover {
  background: rgba(255, 255, 255, 0.08);
}

/* YEARLY MY RANK RANGE SLIDER (1 - 150) */
.dp-range-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  padding: 0 10px 0 12px;
  background: #1b1b1b;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  flex-shrink: 0;
}

.dp-range-label {
  min-width: 56px;
  font-size: 0.68rem;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.56);
  white-space: nowrap;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.dp-range-label--active {
  color: #ffb347;
}

.dp-range-slider {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0 !important;
  padding: 0 !important;
}

.dp-range-slider ::v-deep .v-input__slot {
  margin-bottom: 0 !important;
}

.dp-range-slider ::v-deep .v-slider--horizontal {
  min-height: 20px !important;
  margin-left: 4px !important;
  margin-right: 4px !important;
}

.dp-range-slider ::v-deep .v-slider__thumb {
  width: 10px !important;
  height: 10px !important;
  left: -5px !important;
}

.dp-range-slider ::v-deep .v-slider__thumb::before {
  width: 22px !important;
  height: 22px !important;
  left: -6px !important;
  top: -6px !important;
}

.dp-clear-search-btn {
  padding: 5px 14px;
  border-radius: 4px;
  border: none;
  background: #ffb347;
  color: #1a1a1a;
  font-size: 0.74rem;
  font-weight: 500;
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
  font-size: 0.68rem;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.72);
  background: #24221d;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding: 4px 10px;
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
  flex: 1 1 auto;
  min-height: 0;
  max-height: 368px;
  overflow-y: auto;
}

.dp-list--with-search {
  max-height: 306px;
}

.dp-list::-webkit-scrollbar {
  width: 6px;
}

.dp-list::-webkit-scrollbar-track {
  background: #1a1a1a;
}

.dp-list::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.2);
  border-radius: 3px;
}

.dp-list::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 179, 71, 0.7);
}

/* FLAT LIST ROW (NO NESTED CARDS) */
.dp-card {
  position: relative;
  display: block;
  overflow: hidden;
  background: transparent;
  padding: 8px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
  border-left: 2px solid transparent;
  flex-shrink: 0;
  transition: background-color 0.14s ease, border-left-color 0.14s ease;
}

.dp-row-bg {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  z-index: 0;
  pointer-events: none;
}

.dp-row-overlay {
  position: absolute;
  inset: 0;
  background: rgba(18, 18, 18, 0.85);
  z-index: 1;
  pointer-events: none;
  transition: background-color 0.16s ease;
}

.dp-card--has-cover:hover .dp-row-overlay {
  background: rgba(18, 18, 18, 0.78);
}

.dp-card:last-child {
  border-bottom: none;
}

.dp-card:hover {
  background: rgba(255, 255, 255, 0.045);
  border-left-color: #ffb347;
}

.dp-card--rank-down {
  border-left-color: rgba(239, 83, 80, 0.7);
}

.dp-card--rank-down:hover {
  background: rgba(239, 83, 80, 0.06);
  border-left-color: #ef5350;
}

.dp-card--missing {
  border-left-color: rgba(255, 183, 77, 0.55);
}

.dp-card--missing:hover {
  background: rgba(255, 255, 255, 0.035);
  border-left-color: #ffb74d;
}

.dp-card-content {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: stretch;
  gap: 10px;
}

/* LEFT COLUMN: TIGHT MIDDLE-ALIGNED NAME + AVATAR */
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
  font-size: 0.7rem;
  font-weight: 500;
  color: #ffffff;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.15;
}

.dp-player-name--wrap {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  white-space: normal;
  word-break: normal;
  overflow-wrap: normal;
  line-height: 1.12;
}

.dp-avatar-box {
  position: relative;
  width: 42px;
  height: 42px;
  border-radius: 4px;
  overflow: hidden;
  background: #121212;
  flex-shrink: 0;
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
  font-weight: 700;
  line-height: 1;
  padding: 2px 4px;
  border-radius: 2px;
  background: rgba(18, 18, 18, 0.85);
  color: #ffcc80;
  font-variant-numeric: tabular-nums;
}

/* RIGHT COLUMN: CALM TABULAR STATS */
.dp-stats-col {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  font-variant-numeric: tabular-nums;
}

.dp-stat-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 3px 8px;
}

.dp-stat-item {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.dp-stat-label {
  font-size: 0.62rem;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.48);
  line-height: 1.15;
}

.dp-stat-val-group {
  display: flex;
  align-items: baseline;
  gap: 4px;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
}

.dp-stat-current {
  font-size: 0.72rem;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.9);
  line-height: 1.25;
}

.dp-delta {
  font-size: 0.68rem;
  font-weight: 500;
  line-height: 1.25;
  white-space: nowrap;
}

.dp-delta--pos {
  color: #66bb6a;
}

.dp-delta--neg {
  color: #ef5350;
}

.dp-delta--zero {
  color: rgba(255, 255, 255, 0.45);
}

/* BOTTOM ROW */
.dp-bottom-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-top: 5px;
  padding-top: 4px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.dp-total-pp {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  font-size: 0.72rem;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.85);
  white-space: nowrap;
}

.dp-old-pp {
  color: rgba(255, 255, 255, 0.48);
  font-weight: 400;
}

.dp-pp-arrow {
  color: rgba(255, 179, 71, 0.75);
  font-size: 0.68rem;
}

.dp-new-pp {
  color: #ffffff;
  font-weight: 500;
}

.dp-pp-badge {
  font-size: 0.74rem;
  font-weight: 700;
  color: #ffb347;
  line-height: 1.2;
  white-space: nowrap;
}

.dp-pp-badge--neutral {
  color: #ef5350;
}

.dp-bottom-badges {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.dp-warn-badge {
  display: inline-flex;
  align-items: center;
  font-size: 0.68rem;
  font-weight: 500;
  line-height: 1.2;
  white-space: nowrap;
}

.dp-warn-badge--missing {
  color: #ef9a9a;
}

.dp-warn-flag {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  opacity: 0.9;
}

/* SKELETON LOADING */
.dp-skeleton {
  display: flex;
  gap: 10px;
  padding: 10px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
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
  width: 42px;
  height: 42px;
  border-radius: 4px;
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
  height: 9px;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.08);
}

.dp-skel-name {
  width: 52px;
  height: 8px;
}

.dp-skel-stat {
  width: 44%;
}

.dp-skel-score {
  width: 64px;
}

.dp-skel-pp {
  width: 52px;
  background: rgba(255, 179, 71, 0.16);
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
