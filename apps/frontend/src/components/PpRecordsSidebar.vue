<template>
  <aside class="pp-records-wrapper">
    <div class="pp-records-header d-flex align-center justify-center mb-2">
      <v-icon small color="#ffb347" class="mr-1 flex-shrink-0">mdi-trophy</v-icon>
      <h2 class="pp-records-title font-weight-bold mb-0">
        {{ scopeMode === 'year' ? 'Highest PP plays of this year' : 'Highest PP plays of all time' }}
      </h2>
      <button
        type="button"
        class="pp-year-toggle ml-2"
        :class="{ 'pp-year-toggle--active': scopeMode === 'year' }"
        :aria-pressed="String(scopeMode === 'year')"
        :title="scopeMode === 'year' ? 'Switch back to all-time highest PP plays' : `Show highest PP plays of ${currentYear}`"
        @click="toggleScopeMode"
      >
        {{ currentYear }}
      </button>
    </div>

    <div class="pp-records-panel">
      <!-- Compact Toolbar: Filter Toggle + Sort Select -->
      <div v-if="!loading && activeRecords.length > 0" class="pp-toolbar">
        <div class="d-flex align-center" style="gap: 4px;">
          <button
            type="button"
            class="pp-tool-btn"
            :class="{ 'pp-tool-btn--active': filtersOpen || activeFilterCount > 0 }"
            @click="filtersOpen = !filtersOpen"
          >
            <v-icon x-small :color="filtersOpen || activeFilterCount > 0 ? '#1a1a1a' : '#ffb347'" class="mr-1">
              mdi-filter-variant
            </v-icon>
            <span>Filter</span>
            <span v-if="activeFilterCount > 0" class="pp-filter-badge ml-1">
              {{ activeFilterCount }}
            </span>
          </button>

          <button
            v-if="activeFilterCount > 0"
            type="button"
            class="pp-clear-icon-btn"
            title="Clear all filters"
            @click="resetFilters"
          >
            <v-icon x-small color="#ffcc80">mdi-close</v-icon>
          </button>
        </div>

        <div class="pp-sort-wrap">
          <v-icon x-small color="#ffb347" class="mr-1">mdi-sort</v-icon>
          <div class="pp-sort-dropdown">
            <button
              type="button"
              class="pp-tool-btn pp-sort-trigger"
              :class="{ 'pp-tool-btn--active': sortMenuOpen }"
              @click.stop="sortMenuOpen = !sortMenuOpen"
              aria-haspopup="listbox"
              :aria-expanded="String(sortMenuOpen)"
            >
              <span>{{ currentSortLabel }}</span>
              <v-icon x-small :color="sortMenuOpen ? '#1a1a1a' : '#ffcc80'" class="ml-1">
                {{ sortMenuOpen ? 'mdi-chevron-up' : 'mdi-chevron-down' }}
              </v-icon>
            </button>

            <transition name="pp-menu-fade">
              <div v-if="sortMenuOpen" class="pp-sort-menu" role="listbox">
                <button
                  v-for="opt in sortOptions"
                  :key="opt.value"
                  type="button"
                  class="pp-sort-option"
                  :class="{ 'pp-sort-option--active': sortBy === opt.value }"
                  @click.stop="selectSort(opt.value)"
                >
                  {{ opt.label }}
                </button>
              </div>
            </transition>
          </div>
        </div>
      </div>

      <!-- Collapsible Filter Drawer -->
      <v-expand-transition>
        <div v-if="filtersOpen && !loading && activeRecords.length > 0" class="pp-filter-drawer">
          <!-- Year (Single-select, only shown in All-Time mode) -->
          <div v-if="scopeMode === 'all' && availableYears.length > 0" class="pp-filter-group">
            <span class="pp-filter-label">Year</span>
            <div class="pp-chip-row">
              <button
                type="button"
                class="pp-filter-chip"
                :class="{ 'pp-filter-chip--active': selectedYear === '' }"
                @click="selectedYear = ''"
              >
                All
              </button>
              <button
                v-for="year in availableYears"
                :key="'yr-' + year"
                type="button"
                class="pp-filter-chip"
                :class="{ 'pp-filter-chip--active': selectedYear === year }"
                @click="toggleYear(year)"
              >
                {{ year }}
              </button>
            </div>
          </div>

          <!-- Player (Available names) -->
          <div v-if="availablePlayers.length > 0" class="pp-filter-group">
            <span class="pp-filter-label">Player</span>
            <select v-model="selectedPlayer" class="pp-select pp-select--full" aria-label="Filter by player">
              <option value="">All players ({{ availablePlayers.length }})</option>
              <option
                v-for="p in availablePlayers"
                :key="'pl-' + p.username"
                :value="p.username"
              >
                {{ p.username }} ({{ p.count }})
              </option>
            </select>
          </div>

          <!-- Mods (Multi-select) -->
          <div v-if="availableMods.length > 0" class="pp-filter-group">
            <span class="pp-filter-label">Mods (multi)</span>
            <div class="pp-chip-row">
              <button
                v-for="mod in availableMods"
                :key="'fm-' + mod"
                type="button"
                :class="[
                  'pp-mod-filter-chip',
                  modBadgeClass(mod),
                  { 'pp-mod-filter-chip--active': isModSelected(mod) }
                ]"
                @click="toggleMod(mod)"
              >
                {{ mod }}
              </button>
            </div>
          </div>

          <div class="pp-filter-footer">
            <span class="pp-filter-count">
              {{ filteredAndSortedRecords.length }} / {{ activeRecords.length }} plays
            </span>
            <button
              v-if="activeFilterCount > 0"
              type="button"
              class="pp-reset-link"
              @click="resetFilters"
            >
              Reset
            </button>
          </div>
        </div>
      </v-expand-transition>

      <!-- Loading Skeletons -->
      <div v-if="loading" class="pp-records-list">
        <div v-for="n in 4" :key="'skel-' + n" class="pp-record-skeleton">
          <div class="skel-left">
            <div class="skel-line skel-name"></div>
            <div class="skel-avatar"></div>
          </div>
          <div class="skel-right">
            <div class="skel-line skel-title"></div>
            <div class="skel-line skel-artist"></div>
            <div class="skel-line skel-diff"></div>
            <div class="skel-stats">
              <div class="skel-line skel-stat"></div>
              <div class="skel-line skel-stat"></div>
              <div class="skel-line skel-pp"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Populated Score Cards -->
      <div v-else-if="filteredAndSortedRecords.length > 0" class="pp-records-list">
        <a
          v-for="record in filteredAndSortedRecords"
          :key="record.scoreId || `${record.rank}-${record.player.id}-${record.beatmap.id}`"
          :href="record.scoreUrl || record.beatmap.url"
          target="_blank"
          rel="noopener noreferrer"
          class="pp-record-card text-decoration-none"
          :title="`${record.player.username} — ${record.beatmap.artist} - ${record.beatmap.title} [${record.beatmap.difficulty}] (${formatPp(record.pp)}pp${formatFullDate(record.endedAt) ? ' · ' + formatFullDate(record.endedAt) : ''})`"
        >
          <!-- Blurred & Dimmed Beatmap Cover Background -->
          <div
            v-if="record.beatmap.coverUrl"
            class="pp-card-bg"
            :style="{ backgroundImage: `url(${record.beatmap.coverUrl})` }"
          ></div>
          <div class="pp-card-overlay"></div>

          <!-- Foreground Content -->
          <div class="pp-card-content">
            <!-- Left Column: Player Name + Square Avatar -->
            <div class="pp-player-col">
              <span class="pp-player-name" :title="record.player.username">
                {{ record.player.username }}
              </span>
              <div class="pp-avatar-box">
                <img
                  :src="record.player.avatarUrl"
                  :alt="record.player.username"
                  loading="lazy"
                  class="pp-avatar-img"
                />
                <span
                  :class="['pp-rank-tag', { 'pp-rank-tag--top': record.rank === 1 }]"
                >
                  #{{ record.rank }}
                </span>
              </div>
            </div>

            <!-- Right Column: Beatmap Details, Grade/Mods, and Stats -->
            <div class="pp-info-col">
              <div class="pp-info-top">
                <div class="pp-map-meta">
                  <div class="pp-map-title" :title="record.beatmap.title">
                    {{ record.beatmap.title }}
                  </div>
                  <div class="pp-map-artist" :title="record.beatmap.artist">
                    {{ record.beatmap.artist }}
                  </div>
                  <div class="pp-map-diff" :title="record.beatmap.difficulty">
                    {{ record.beatmap.difficulty }}
                  </div>
                </div>

                <div class="pp-grade-col">
                  <span
                    :class="['pp-grade-badge', gradeBadgeClass(record.grade)]"
                    :title="`Grade ${formatGrade(record.grade)}`"
                  >
                    {{ formatGrade(record.grade) }}
                  </span>
                  <div v-if="record.mods && record.mods.length > 0" class="pp-mods-row">
                    <span
                      v-for="(mod, mIdx) in sortedMods(record.mods)"
                      :key="`${record.rank}-mod-${mIdx}`"
                      :class="['pp-mod-badge', modBadgeClass(mod)]"
                    >
                      {{ mod }}
                    </span>
                  </div>
                </div>
              </div>

              <!-- Bottom Stats Row: combo/maxcombo, acc%, year, pp -->
              <div class="pp-stats-row">
                <span class="pp-stat-combo">
                  {{ formatCombo(record.combo, record.beatmap.maxCombo) }}
                </span>
                <span class="pp-stat-acc">
                  {{ formatAccuracy(record.accuracy) }}
                </span>
                <span
                  v-if="playYear(record.endedAt)"
                  class="pp-stat-year"
                  :title="formatFullDate(record.endedAt)"
                >
                  {{ playYear(record.endedAt) }}
                </span>
                <span class="pp-stat-pp">
                  {{ formatPp(record.pp) }}pp
                </span>
              </div>
            </div>
          </div>
        </a>
      </div>

      <!-- Filtered Empty State -->
      <div v-else-if="activeRecords.length > 0" class="pp-empty-state pa-4 text-center">
        <v-icon size="28" color="#ffb347" class="mb-2">mdi-filter-off-outline</v-icon>
        <div class="subtitle-2 white--text font-weight-bold mb-1">
          No plays match your filters
        </div>
        <button type="button" class="pp-tool-btn pp-tool-btn--active mt-2" @click="resetFilters">
          Clear filters
        </button>
      </div>

      <!-- Empty / Waiting State -->
      <div v-else class="pp-empty-state pa-5 text-center">
        <v-icon size="32" color="#ffb347" class="mb-2">mdi-chart-line</v-icon>
        <div class="subtitle-2 white--text font-weight-bold mb-1">
          {{
            error
              ? 'Unable to load PP records'
              : scopeMode === 'year' && records.length > 0
                ? `No ${currentYear} PP plays yet`
                : 'PP Tracker Ready'
          }}
        </div>
        <div class="caption grey--text text--lighten-1">
          {{
            error
              ? 'Could not reach the osu! Malaysia PP tracker feed right now.'
              : scopeMode === 'year' && records.length > 0
                ? `No top Malaysian PP plays recorded for ${currentYear} yet.`
                : 'Connect your Cloudflare Worker endpoint to display live Malaysian PP records.'
          }}
        </div>
      </div>
    </div>
  </aside>
</template>

<script lang="ts">
import { Component, Vue } from 'vue-property-decorator';
import axios from 'axios';

export interface PpRecordEntry {
  rank: number;
  scoreId?: number | null;
  scoreUrl?: string;
  player: {
    id: number;
    username: string;
    avatarUrl: string;
    profileUrl?: string;
  };
  beatmap: {
    id: number;
    setId: number;
    title: string;
    artist: string;
    difficulty: string;
    coverUrl: string;
    url: string;
    maxCombo?: number | null;
  };
  combo: number;
  accuracy: number;
  pp: number;
  grade: string;
  mods: string[];
  endedAt?: string | null;
}

const MOD_PRIORITY: Record<string, number> = {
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
  NM: 100,
};

const PREVIEW_RECORDS: PpRecordEntry[] = [
  {
    rank: 1,
    scoreId: 1,
    scoreUrl: 'https://osu.ppy.sh/rankings/osu/performance?country=MY',
    player: {
      id: 15271985,
      username: 'PreviewPlayer',
      avatarUrl: 'https://a.ppy.sh/15271985',
    },
    beatmap: {
      id: 764082,
      setId: 346104,
      title: 'AugoEidEs',
      artist: 'DystopiaGround',
      difficulty: 'oyasumi',
      coverUrl: 'https://assets.ppy.sh/beatmaps/346104/covers/card@2x.jpg',
      url: 'https://osu.ppy.sh/beatmapsets/346104#osu/764082',
      maxCombo: 1941,
    },
    combo: 1941,
    accuracy: 99.18,
    pp: 1284,
    grade: 'SH',
    mods: ['HD', 'DT'],
    endedAt: '2026-08-14T12:00:00Z',
  },
  {
    rank: 2,
    scoreId: 2,
    scoreUrl: 'https://osu.ppy.sh/rankings/osu/performance?country=MY',
    player: {
      id: 15271985,
      username: 'PreviewPlayer',
      avatarUrl: 'https://a.ppy.sh/15271985',
    },
    beatmap: {
      id: 2449759,
      setId: 1174491,
      title: 'Xevel',
      artist: 'Tatsh',
      difficulty: 'CAN YOU HEAR MY SOUL AND DARKNESS',
      coverUrl: 'https://assets.ppy.sh/beatmaps/1174491/covers/card@2x.jpg',
      url: 'https://osu.ppy.sh/beatmapsets/1174491#osu/2449759',
      maxCombo: 1852,
    },
    combo: 1848,
    accuracy: 99.52,
    pp: 1215,
    grade: 'S',
    mods: ['DT'],
    endedAt: '2025-11-02T10:00:00Z',
  },
  {
    rank: 3,
    scoreId: 3,
    scoreUrl: 'https://osu.ppy.sh/rankings/osu/performance?country=MY',
    player: {
      id: 8226107,
      username: 'Chiyuu',
      avatarUrl: 'https://a.ppy.sh/8226107',
    },
    beatmap: {
      id: 5109853,
      setId: 2364885,
      title: 'Humiliation Supreme',
      artist: 'Manticora',
      difficulty: 'Extra',
      coverUrl: 'https://assets.ppy.sh/beatmaps/2364885/covers/card@2x.jpg',
      url: 'https://osu.ppy.sh/beatmapsets/2364885#osu/5109853',
      maxCombo: 2310,
    },
    combo: 2290,
    accuracy: 98.41,
    pp: 1142,
    grade: 'A',
    mods: ['HD', 'HR'],
    endedAt: '2025-04-19T16:30:00Z',
  },
  {
    rank: 4,
    scoreId: 4,
    scoreUrl: 'https://osu.ppy.sh/rankings/osu/performance?country=MY',
    player: {
      id: 8226107,
      username: 'Chiyuu',
      avatarUrl: 'https://a.ppy.sh/8226107',
    },
    beatmap: {
      id: 764082,
      setId: 346104,
      title: 'AugoEidEs',
      artist: 'DystopiaGround',
      difficulty: 'oyasumi',
      coverUrl: 'https://assets.ppy.sh/beatmaps/346104/covers/card@2x.jpg',
      url: 'https://osu.ppy.sh/beatmapsets/346104#osu/764082',
      maxCombo: 1941,
    },
    combo: 1941,
    accuracy: 100.0,
    pp: 1098,
    grade: 'XH',
    mods: ['HD', 'NC'],
    endedAt: '2024-09-10T08:15:00Z',
  },
];

const PREVIEW_YEARLY_RECORDS: PpRecordEntry[] = [
  {
    rank: 1,
    scoreId: 101,
    scoreUrl: 'https://osu.ppy.sh/rankings/osu/performance?country=MY',
    player: {
      id: 15271985,
      username: 'PreviewPlayer',
      avatarUrl: 'https://a.ppy.sh/15271985',
    },
    beatmap: {
      id: 764082,
      setId: 346104,
      title: 'AugoEidEs',
      artist: 'DystopiaGround',
      difficulty: 'oyasumi',
      coverUrl: 'https://assets.ppy.sh/beatmaps/346104/covers/card@2x.jpg',
      url: 'https://osu.ppy.sh/beatmapsets/346104#osu/764082',
      maxCombo: 1941,
    },
    combo: 1941,
    accuracy: 99.18,
    pp: 1284,
    grade: 'SH',
    mods: ['HD', 'DT'],
    endedAt: '2026-08-14T12:00:00Z',
  },
  {
    rank: 2,
    scoreId: 102,
    scoreUrl: 'https://osu.ppy.sh/rankings/osu/performance?country=MY',
    player: {
      id: 8226107,
      username: 'Chiyuu',
      avatarUrl: 'https://a.ppy.sh/8226107',
    },
    beatmap: {
      id: 2449759,
      setId: 1174491,
      title: 'Xevel',
      artist: 'Tatsh',
      difficulty: 'CAN YOU HEAR MY SOUL AND DARKNESS',
      coverUrl: 'https://assets.ppy.sh/beatmaps/1174491/covers/card@2x.jpg',
      url: 'https://osu.ppy.sh/beatmapsets/1174491#osu/2449759',
      maxCombo: 1852,
    },
    combo: 1812,
    accuracy: 98.95,
    pp: 1086,
    grade: 'S',
    mods: ['HD', 'DT'],
    endedAt: '2026-05-21T14:20:00Z',
  },
  {
    rank: 3,
    scoreId: 103,
    scoreUrl: 'https://osu.ppy.sh/rankings/osu/performance?country=MY',
    player: {
      id: 4504101,
      username: 'SampleGainer',
      avatarUrl: 'https://a.ppy.sh/4504101',
    },
    beatmap: {
      id: 5109853,
      setId: 2364885,
      title: 'Humiliation Supreme',
      artist: 'Manticora',
      difficulty: 'Extra',
      coverUrl: 'https://assets.ppy.sh/beatmaps/2364885/covers/card@2x.jpg',
      url: 'https://osu.ppy.sh/beatmapsets/2364885#osu/5109853',
      maxCombo: 2310,
    },
    combo: 2180,
    accuracy: 98.72,
    pp: 974,
    grade: 'A',
    mods: ['DT'],
    endedAt: '2026-10-03T09:40:00Z',
  },
  {
    rank: 4,
    scoreId: 104,
    scoreUrl: 'https://osu.ppy.sh/rankings/osu/performance?country=MY',
    player: {
      id: 3633477,
      username: 'MYTopPlayer',
      avatarUrl: 'https://a.ppy.sh/3633477',
    },
    beatmap: {
      id: 764082,
      setId: 346104,
      title: 'AugoEidEs',
      artist: 'DystopiaGround',
      difficulty: 'oyasumi',
      coverUrl: 'https://assets.ppy.sh/beatmaps/346104/covers/card@2x.jpg',
      url: 'https://osu.ppy.sh/beatmapsets/346104#osu/764082',
      maxCombo: 1941,
    },
    combo: 1902,
    accuracy: 99.41,
    pp: 912,
    grade: 'SH',
    mods: ['HD', 'HR'],
    endedAt: '2026-11-18T17:05:00Z',
  },
];

@Component
class PpRecordsSidebar extends Vue {
  records: PpRecordEntry[] = [];
  yearlyRecords: PpRecordEntry[] = [];
  currentYear = String(new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCFullYear());
  scopeMode: 'all' | 'year' = 'all';
  loading = true;
  error = false;

  // Filter & sort state
  filtersOpen = false;
  sortMenuOpen = false;
  selectedYear = '';
  selectedPlayer = '';
  selectedMods: string[] = [];
  sortBy: 'pp-desc' | 'pp-asc' | 'acc-desc' | 'combo-desc' | 'newest' | 'oldest' = 'pp-desc';
  outsideClickHandler: (() => void) | null = null;

  sortOptions: Array<{ value: 'pp-desc' | 'pp-asc' | 'acc-desc' | 'combo-desc' | 'newest' | 'oldest'; label: string }> = [
    { value: 'pp-desc', label: 'PP ↓' },
    { value: 'pp-asc', label: 'PP ↑' },
    { value: 'acc-desc', label: 'Acc ↓' },
    { value: 'combo-desc', label: 'Combo ↓' },
    { value: 'newest', label: 'Newest' },
    { value: 'oldest', label: 'Oldest' },
  ];

  get currentSortLabel(): string {
    const found = this.sortOptions.find((o) => o.value === this.sortBy);
    return found ? found.label : 'PP ↓';
  }

  get activeRecords(): PpRecordEntry[] {
    if (this.scopeMode !== 'year') {
      return this.records;
    }
    if (this.yearlyRecords.length > 0) {
      return this.yearlyRecords;
    }
    // Graceful fallback if live Worker hasn't been redeployed with yearlyRecords yet
    return this.records
      .filter((r) => this.playYear(r.endedAt) === this.currentYear)
      .map((r, idx) => ({
        ...r,
        rank: idx + 1,
      }));
  }

  get availableYears(): string[] {
    const years = new Set<string>();
    for (const r of this.records) {
      const y = this.playYear(r.endedAt);
      if (y) years.add(y);
    }
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }

  get availablePlayers(): Array<{ username: string; count: number }> {
    const counts = new Map<string, number>();
    for (const r of this.activeRecords) {
      const name = r.player && r.player.username ? r.player.username : '';
      if (!name) continue;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([username, count]) => ({ username, count }))
      .sort((a, b) => a.username.localeCompare(b.username, undefined, { sensitivity: 'base' }));
  }

  get availableMods(): string[] {
    const mods = new Set<string>();
    let hasNoMod = false;
    for (const r of this.activeRecords) {
      if (!r.mods || r.mods.length === 0) {
        hasNoMod = true;
      } else {
        for (const m of r.mods) {
          if (m) mods.add(m.toUpperCase());
        }
      }
    }
    const list = this.sortedMods(Array.from(mods));
    if (hasNoMod) list.push('NM');
    return list;
  }

  get activeFilterCount(): number {
    let count = 0;
    if (this.scopeMode === 'all' && this.selectedYear) count++;
    if (this.selectedPlayer) count++;
    if (this.selectedMods.length > 0) count += this.selectedMods.length;
    return count;
  }

  get filteredAndSortedRecords(): PpRecordEntry[] {
    const filtered = this.activeRecords.filter((r) => {
      if (this.scopeMode === 'all' && this.selectedYear && this.playYear(r.endedAt) !== this.selectedYear) {
        return false;
      }

      if (this.selectedPlayer && (!r.player || r.player.username !== this.selectedPlayer)) {
        return false;
      }

      if (this.selectedMods.length > 0) {
        const recordMods = (r.mods || []).map((m) => m.toUpperCase());
        if (this.selectedMods.includes('NM')) {
          if (recordMods.length > 0) return false;
        } else {
          const hasAll = this.selectedMods.every((m) => recordMods.includes(m));
          if (!hasAll) return false;
        }
      }

      return true;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (this.sortBy === 'pp-asc') return a.pp - b.pp;
      if (this.sortBy === 'acc-desc') return b.accuracy - a.accuracy || b.pp - a.pp;
      if (this.sortBy === 'combo-desc') return b.combo - a.combo || b.pp - a.pp;
      if (this.sortBy === 'newest') {
        return this.parseTimestamp(b.endedAt) - this.parseTimestamp(a.endedAt) || b.pp - a.pp;
      }
      if (this.sortBy === 'oldest') {
        const ta = this.parseTimestamp(a.endedAt) || Number.MAX_SAFE_INTEGER;
        const tb = this.parseTimestamp(b.endedAt) || Number.MAX_SAFE_INTEGER;
        return ta - tb || b.pp - a.pp;
      }
      return b.pp - a.pp;
    });

    return sorted;
  }

  async mounted() {
    this.outsideClickHandler = () => {
      this.sortMenuOpen = false;
    };
    document.addEventListener('click', this.outsideClickHandler);

    if (this.$route && this.$route.query && this.$route.query.previewPp !== undefined) {
      this.records = PREVIEW_RECORDS;
      this.yearlyRecords = PREVIEW_YEARLY_RECORDS;
      this.currentYear = '2026';
      this.loading = false;
      return;
    }

    await this.loadRecords();
  }

  beforeDestroy() {
    if (this.outsideClickHandler) {
      document.removeEventListener('click', this.outsideClickHandler);
    }
  }

  toggleScopeMode() {
    this.scopeMode = this.scopeMode === 'year' ? 'all' : 'year';
    this.selectedYear = '';
    if (
      this.selectedPlayer &&
      !this.availablePlayers.some((p) => p.username === this.selectedPlayer)
    ) {
      this.selectedPlayer = '';
    }
  }

  private applyPayload(data: any) {
    this.records = Array.isArray(data && data.records) ? data.records : [];
    this.yearlyRecords = Array.isArray(data && data.yearlyRecords) ? data.yearlyRecords : [];
    if (data && typeof data.currentYear === 'string' && /^\d{4}$/.test(data.currentYear)) {
      this.currentYear = data.currentYear;
    }
  }

  selectSort(value: 'pp-desc' | 'pp-asc' | 'acc-desc' | 'combo-desc' | 'newest' | 'oldest') {
    this.sortBy = value;
    this.sortMenuOpen = false;
  }

  private async fetchLiveRecords(apiUrl: string): Promise<any | null> {
    let res = await axios.get(apiUrl, { timeout: 10000 });
    let data = res.data || {};
    // Bypass stale browser HTTP cache if an old pre-v2 response without yearlyRecords was cached
    if (Array.isArray(data.records) && data.records.length > 0 && !Array.isArray(data.yearlyRecords)) {
      try {
        const sep = apiUrl.includes('?') ? '&' : '?';
        const freshRes = await axios.get(`${apiUrl}${sep}v=2`, { timeout: 10000 });
        if (freshRes.data && Array.isArray(freshRes.data.records) && freshRes.data.records.length > 0) {
          data = freshRes.data;
        }
      } catch (_) {
        // Keep initial response
      }
    }
    return data;
  }

  async loadRecords() {
    this.loading = true;
    this.error = false;

    const envApiUrl = (process.env.VUE_APP_PP_RECORDS_URL || '').trim();
    const fallbackUrl = `${process.env.BASE_URL || '/'}data/pp-records.json`;

    if (envApiUrl) {
      try {
        const envData = await this.fetchLiveRecords(envApiUrl);
        const list = envData && Array.isArray(envData.records) ? envData.records : [];
        if (list.length > 0) {
          this.applyPayload(envData);
          this.loading = false;
          return;
        }
      } catch (_) {
        // Fall back to static JSON below
      }
    }

    try {
      const fallbackRes = await axios.get(fallbackUrl, { timeout: 10000 });
      const data = fallbackRes.data || {};
      const runtimeApiUrl = typeof data.apiUrl === 'string' ? data.apiUrl.trim() : '';

      if (runtimeApiUrl && runtimeApiUrl !== envApiUrl) {
        try {
          const liveData = await this.fetchLiveRecords(runtimeApiUrl);
          const liveList = liveData && Array.isArray(liveData.records) ? liveData.records : [];
          if (liveList.length > 0) {
            this.applyPayload(liveData);
            this.loading = false;
            return;
          }
        } catch (_) {
          // Fall back to records in static JSON
        }
      }

      this.applyPayload(data);
      this.loading = false;
      return;
    } catch (_) {
      // Both remote and fallback failed
    }

    this.error = true;
    this.loading = false;
  }

  toggleYear(year: string) {
    this.selectedYear = this.selectedYear === year ? '' : year;
  }

  isModSelected(mod: string): boolean {
    return this.selectedMods.includes(mod.toUpperCase());
  }

  toggleMod(mod: string) {
    const upper = mod.toUpperCase();
    if (upper === 'NM') {
      this.selectedMods = this.selectedMods.includes('NM') ? [] : ['NM'];
      return;
    }

    const withoutNm = this.selectedMods.filter((m) => m !== 'NM');
    if (withoutNm.includes(upper)) {
      this.selectedMods = withoutNm.filter((m) => m !== upper);
    } else {
      this.selectedMods = this.sortedMods([...withoutNm, upper]);
    }
  }

  resetFilters() {
    this.selectedYear = '';
    this.selectedPlayer = '';
    this.selectedMods = [];
  }

  playYear(endedAt?: string | null): string {
    if (!endedAt || typeof endedAt !== 'string') return '';
    const match = endedAt.match(/^(\d{4})/);
    if (match) return match[1];
    const d = new Date(endedAt);
    return isNaN(d.getTime()) ? '' : String(d.getUTCFullYear());
  }

  parseTimestamp(endedAt?: string | null): number {
    if (!endedAt) return 0;
    const ms = Date.parse(endedAt);
    return isNaN(ms) ? 0 : ms;
  }

  formatFullDate(endedAt?: string | null): string {
    if (!endedAt) return '';
    const d = new Date(endedAt);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }

  formatGrade(grade: string): string {
    const g = (grade || '').toUpperCase();
    if (g === 'XH' || g === 'X') return 'SS';
    if (g === 'SH') return 'S';
    return g || 'S';
  }

  gradeBadgeClass(grade: string): string {
    const g = (grade || '').toUpperCase();
    if (g === 'XH' || g === 'SH') return 'grade-silver';
    if (g === 'X' || g === 'S') return 'grade-gold';
    if (g === 'A') return 'grade-green';
    if (g === 'B') return 'grade-blue';
    if (g === 'C') return 'grade-purple';
    return 'grade-red';
  }

  sortedMods(mods: string[]): string[] {
    if (!Array.isArray(mods)) return [];
    return [...mods].sort((a, b) => {
      const pa = MOD_PRIORITY[(a || '').toUpperCase()] ?? 50;
      const pb = MOD_PRIORITY[(b || '').toUpperCase()] ?? 50;
      return pa - pb;
    });
  }

  modBadgeClass(mod: string): string {
    const m = (mod || '').toUpperCase();
    if (m === 'HD') return 'mod-hd';
    if (m === 'DT' || m === 'NC') return 'mod-dt';
    if (m === 'HR') return 'mod-hr';
    if (m === 'EZ' || m === 'FL') return 'mod-ez';
    return 'mod-default';
  }

  formatCombo(combo: number, maxCombo?: number | null): string {
    const c = typeof combo === 'number' ? combo : 0;
    if (maxCombo && maxCombo > 0) {
      return `${c}/${maxCombo}x`;
    }
    return `${c}x`;
  }

  formatAccuracy(accuracy: number): string {
    const num = Number(accuracy);
    if (isNaN(num)) return '0.00%';
    return `${num.toFixed(2)}%`;
  }

  formatPp(pp: number): string {
    const num = Math.round(Number(pp) || 0);
    return num.toLocaleString('en-US');
  }
}

export default PpRecordsSidebar;
</script>

<style lang="scss" scoped>
.pp-records-wrapper {
  width: 100%;
  max-width: 360px;
  max-height: 100%;
  display: flex;
  flex-direction: column;
}

.pp-records-header {
  flex-shrink: 0;
  user-select: none;
}

.pp-records-title {
  font-size: 0.9rem;
  line-height: 1.3;
  color: #ffcc80;
  letter-spacing: 0.25px;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.75);
  white-space: nowrap;
}

.pp-year-toggle {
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

.pp-year-toggle:hover {
  color: #ffcc80;
  border-color: #ffb347;
  background: rgba(28, 22, 12, 0.88);
}

.pp-year-toggle:active {
  transform: translateY(1px);
}

.pp-year-toggle--active {
  background: #ffb347;
  border-color: #ffb347;
  color: #1a1a1a;
  box-shadow: 0 0 10px rgba(255, 179, 71, 0.42);
}

.pp-year-toggle--active:hover {
  background: #ff9f1c;
  border-color: #ff9f1c;
  color: #1a1a1a;
}

.pp-records-panel {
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

/* TOOLBAR & FILTER DRAWER */
.pp-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 6px;
  flex-shrink: 0;
}

.pp-tool-btn {
  display: inline-flex;
  align-items: center;
  padding: 3px 9px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 179, 71, 0.3);
  color: #e4e4ec;
  font-size: 0.7rem;
  font-weight: 700;
  cursor: pointer;
  outline: none;
  transition: all 0.16s ease;
}

.pp-tool-btn:hover {
  border-color: #ffb347;
  background: rgba(255, 179, 71, 0.14);
}

.pp-tool-btn--active {
  background: #ffb347;
  border-color: #ffb347;
  color: #1a1a1a;
}

.pp-tool-btn--active:hover {
  background: #ff9f1c;
}

.pp-filter-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 15px;
  height: 15px;
  padding: 0 4px;
  border-radius: 999px;
  background: rgba(26, 26, 26, 0.22);
  font-size: 0.62rem;
  font-weight: 900;
  line-height: 1;
}

.pp-clear-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: rgba(255, 179, 71, 0.14);
  border: 1px solid rgba(255, 179, 71, 0.35);
  cursor: pointer;
  outline: none;
}

.pp-clear-icon-btn:hover {
  background: rgba(255, 179, 71, 0.28);
}

.pp-sort-wrap {
  display: inline-flex;
  align-items: center;
}

.pp-sort-dropdown {
  position: relative;
  display: inline-flex;
}

.pp-sort-trigger {
  padding: 3px 7px 3px 9px;
  white-space: nowrap;
}

.pp-sort-menu {
  position: absolute;
  top: calc(100% + 5px);
  right: 0;
  min-width: 102px;
  background: rgba(15, 16, 24, 0.98);
  border: 1px solid rgba(255, 179, 71, 0.42);
  border-radius: 8px;
  padding: 4px;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.65);
  z-index: 35;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.pp-sort-option {
  width: 100%;
  text-align: left;
  padding: 4px 8px;
  border-radius: 5px;
  border: none;
  background: transparent;
  color: #d6d6e0;
  font-size: 0.7rem;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  outline: none;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.pp-sort-option:hover {
  background: rgba(255, 179, 71, 0.14);
  color: #ffffff;
}

.pp-sort-option--active {
  background: #ffb347;
  color: #1a1a1a;
}

.pp-sort-option--active:hover {
  background: #ff9f1c;
  color: #1a1a1a;
}

.pp-menu-fade-enter-active,
.pp-menu-fade-leave-active {
  transition: opacity 0.14s ease, transform 0.14s ease;
}

.pp-menu-fade-enter,
.pp-menu-fade-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.pp-select {
  background: #181924;
  color: #f3f4f6;
  border: 1px solid rgba(255, 179, 71, 0.3);
  border-radius: 6px;
  padding: 2px 6px;
  font-size: 0.7rem;
  font-weight: 700;
  outline: none;
  cursor: pointer;
  transition: border-color 0.16s ease;
}

.pp-select:focus,
.pp-select:hover {
  border-color: #ffb347;
}

.pp-select option {
  background: #181924;
  color: #f3f4f6;
}

.pp-select--full {
  width: 100%;
  padding: 4px 7px;
}

.pp-filter-drawer {
  background: rgba(12, 12, 18, 0.85);
  border: 1px solid rgba(255, 179, 71, 0.24);
  border-radius: 8px;
  padding: 7px 8px;
  margin-bottom: 6px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex-shrink: 0;
}

.pp-filter-group {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.pp-filter-label {
  font-size: 0.6rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: #9e9eb0;
}

.pp-chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.pp-filter-chip {
  padding: 2px 7px;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #d6d6e0;
  font-size: 0.66rem;
  font-weight: 700;
  cursor: pointer;
  outline: none;
  transition: all 0.15s ease;
}

.pp-filter-chip:hover {
  border-color: rgba(255, 179, 71, 0.6);
  color: #ffffff;
}

.pp-filter-chip--active {
  background: #ffb347;
  border-color: #ffb347;
  color: #1a1a1a;
}

.pp-mod-filter-chip {
  font-size: 0.64rem;
  font-weight: 800;
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid transparent;
  cursor: pointer;
  outline: none;
  opacity: 0.58;
  transition: opacity 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease;
}

.pp-mod-filter-chip:hover {
  opacity: 0.9;
}

.pp-mod-filter-chip--active {
  opacity: 1;
  box-shadow: 0 0 0 1.5px #ffb347;
}

.pp-filter-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 4px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.pp-filter-count {
  font-size: 0.66rem;
  color: #9e9eb0;
  font-weight: 600;
}

.pp-reset-link {
  background: transparent;
  border: none;
  color: #ffcc80;
  font-size: 0.66rem;
  font-weight: 700;
  cursor: pointer;
  padding: 0;
  outline: none;
}

.pp-reset-link:hover {
  text-decoration: underline;
}

.pp-records-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1 1 auto;
  min-height: 0;
  max-height: 368px;
  overflow-y: auto;
  padding-right: 4px;
}

.pp-records-list::-webkit-scrollbar {
  width: 5px;
}

.pp-records-list::-webkit-scrollbar-track {
  background: rgba(255, 255, 255, 0.05);
  border-radius: 4px;
}

.pp-records-list::-webkit-scrollbar-thumb {
  background: rgba(255, 179, 71, 0.45);
  border-radius: 4px;
}

.pp-records-list::-webkit-scrollbar-thumb:hover {
  background: #ffb347;
}

/* SCORE CARD */
.pp-record-card {
  position: relative;
  display: block;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid rgba(255, 179, 71, 0.28);
  background-color: #181820;
  padding: 6px 8px;
  flex-shrink: 0;
  transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}

.pp-record-card:hover {
  transform: translateY(-1px);
  border-color: #ffb347;
  box-shadow: 0 4px 16px rgba(255, 179, 71, 0.28);
}

.pp-card-bg {
  position: absolute;
  inset: -6px;
  background-size: cover;
  background-position: center;
  filter: blur(2.5px) brightness(0.75) saturate(1.1);
  transform: scale(1.06);
  z-index: 0;
  transition: filter 0.25s ease, transform 0.25s ease;
}

.pp-record-card:hover .pp-card-bg {
  filter: blur(1.5px) brightness(0.86) saturate(1.15);
  transform: scale(1.09);
}

.pp-card-overlay {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    90deg,
    rgba(12, 12, 18, 0.54) 0%,
    rgba(12, 12, 18, 0.34) 55%,
    rgba(12, 12, 18, 0.46) 100%
  );
  z-index: 1;
}

.pp-card-content {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: stretch;
  gap: 10px;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95), 0 0 8px rgba(0, 0, 0, 0.75);
}

/* LEFT COLUMN: PLAYER NAME + AVATAR */
.pp-player-col {
  width: 60px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
}

.pp-player-name {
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

.pp-avatar-box {
  position: relative;
  width: 44px;
  height: 44px;
  border-radius: 6px;
  overflow: hidden;
  border: 1.5px solid rgba(255, 179, 71, 0.55);
  background: #121218;
  flex-shrink: 0;
}

.pp-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.pp-rank-tag {
  position: absolute;
  top: 2px;
  left: 2px;
  font-size: 0.58rem;
  font-weight: 900;
  line-height: 1;
  padding: 2px 4px;
  border-radius: 4px;
  background: rgba(14, 14, 20, 0.85);
  color: #ffcc80;
  border: 1px solid rgba(255, 179, 71, 0.45);
  text-shadow: none;
}

.pp-rank-tag--top {
  background: #ffb347;
  color: #1a1a1a;
  border-color: #fed673;
}

/* RIGHT COLUMN: MAP META + GRADE/MODS + BOTTOM STATS */
.pp-info-col {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.pp-info-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 6px;
}

.pp-map-meta {
  flex: 1 1 auto;
  min-width: 0;
}

.pp-map-title {
  font-size: 0.78rem;
  font-weight: 700;
  color: #ffffff;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pp-map-artist {
  font-size: 0.68rem;
  color: #d6d6e0;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pp-map-diff {
  font-size: 0.66rem;
  font-weight: 600;
  color: #ffd89b;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pp-grade-col {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
}

.pp-grade-badge {
  font-size: 0.72rem;
  font-weight: 900;
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid transparent;
  line-height: 1.2;
  text-shadow: none;
}

.pp-grade-badge.grade-silver {
  background: rgba(30, 36, 46, 0.88);
  color: #e2e8f0;
  border-color: rgba(226, 232, 240, 0.6);
}

.pp-grade-badge.grade-gold {
  background: rgba(42, 34, 14, 0.88);
  color: #facc15;
  border-color: rgba(250, 204, 21, 0.6);
}

.pp-grade-badge.grade-green {
  background: rgba(18, 38, 26, 0.88);
  color: #4ade80;
  border-color: rgba(74, 222, 128, 0.55);
}

.pp-grade-badge.grade-blue {
  background: rgba(18, 32, 52, 0.88);
  color: #60a5fa;
  border-color: rgba(96, 165, 250, 0.55);
}

.pp-grade-badge.grade-purple {
  background: rgba(38, 20, 52, 0.88);
  color: #c084fc;
  border-color: rgba(192, 132, 252, 0.55);
}

.pp-grade-badge.grade-red {
  background: rgba(52, 18, 22, 0.88);
  color: #f87171;
  border-color: rgba(248, 113, 113, 0.55);
}

.pp-mods-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 3px;
  max-width: 84px;
}

.pp-mod-badge {
  font-size: 0.6rem;
  font-weight: 800;
  padding: 1px 4px;
  border-radius: 3px;
  border: 1px solid transparent;
  line-height: 1.2;
  text-shadow: none;
}

.mod-hd {
  background: rgba(42, 34, 12, 0.88);
  color: #facc15;
  border-color: rgba(250, 204, 21, 0.45);
}

.mod-dt {
  background: rgba(36, 20, 48, 0.88);
  color: #c084fc;
  border-color: rgba(192, 132, 252, 0.45);
}

.mod-hr {
  background: rgba(48, 18, 22, 0.88);
  color: #f87171;
  border-color: rgba(248, 113, 113, 0.45);
}

.mod-ez {
  background: rgba(18, 42, 28, 0.88);
  color: #4ade80;
  border-color: rgba(74, 222, 128, 0.45);
}

.mod-default {
  background: rgba(24, 24, 34, 0.88);
  color: #e5e7eb;
  border-color: rgba(255, 255, 255, 0.3);
}

/* BOTTOM STATS ROW */
.pp-stats-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  margin-top: 4px;
  padding-top: 4px;
  border-top: 1px solid rgba(255, 255, 255, 0.14);
}

.pp-stat-combo {
  font-size: 0.66rem;
  font-weight: 600;
  color: #e2e2ea;
  white-space: nowrap;
}

.pp-stat-acc {
  font-size: 0.66rem;
  font-weight: 700;
  color: #ffffff;
  white-space: nowrap;
}

.pp-stat-year {
  font-size: 0.64rem;
  font-weight: 700;
  color: #c8cad6;
  background: rgba(14, 14, 20, 0.65);
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 4px;
  padding: 0 4px;
  line-height: 1.35;
  white-space: nowrap;
  text-shadow: none;
}

.pp-stat-pp {
  font-size: 0.7rem;
  font-weight: 900;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(28, 22, 12, 0.9);
  border: 1px solid rgba(255, 179, 71, 0.65);
  color: #ffcc80;
  line-height: 1.25;
  white-space: nowrap;
  text-shadow: none;
}

/* SKELETON LOADING */
.pp-record-skeleton {
  display: flex;
  gap: 10px;
  padding: 6px 8px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 179, 71, 0.14);
  animation: skelPulse 1.5s ease-in-out infinite;
}

.skel-left {
  width: 60px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
}

.skel-avatar {
  width: 44px;
  height: 44px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.08);
}

.skel-right {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 5px;
}

.skel-line {
  height: 9px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.08);
}

.skel-name {
  width: 52px;
  height: 8px;
}

.skel-title {
  width: 78%;
  height: 11px;
}

.skel-artist {
  width: 52%;
}

.skel-diff {
  width: 64%;
}

.skel-stats {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-top: 3px;
}

.skel-stat {
  width: 50px;
}

.skel-pp {
  width: 48px;
  background: rgba(255, 179, 71, 0.18);
}

@keyframes skelPulse {
  0%, 100% {
    opacity: 0.55;
  }
  50% {
    opacity: 1;
  }
}

@media (max-width: 1263px) {
  .pp-records-wrapper {
    max-width: 520px;
    margin: 0 auto;
  }

  .pp-records-list {
    max-height: 380px;
  }
}
</style>
