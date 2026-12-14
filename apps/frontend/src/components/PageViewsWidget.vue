<template>
  <div
    class="pv-root"
    @mouseenter="onMouseEnter"
    @mouseleave="onMouseLeave"
  >
    <!-- Views Pill Button -->
    <button
      type="button"
      class="pv-pill"
      :class="{ 'pv-pill--active': hoverOpen || pinnedOpen }"
      @click.stop="togglePinned"
      aria-haspopup="true"
      :aria-expanded="String(hoverOpen || pinnedOpen)"
    >
      <v-icon small color="#ffb347" class="mr-2">mdi-eye-outline</v-icon>
      <span class="pv-count">{{ loading ? '...' : formattedTotal }}</span>
      <span class="pv-label ml-1">{{ total === 1 ? 'view' : 'views' }}</span>
    </button>

    <!-- Downward Hover Popover Card (Top 3 Countries Only) -->
    <transition name="pv-drop">
      <div
        v-if="hoverOpen && !pinnedOpen && !loading"
        class="pv-popover"
        @mouseenter="onMouseEnter"
        @mouseleave="onMouseLeave"
      >
        <div class="pv-popover-header">
          <div class="d-flex align-center">
            <v-icon small color="#ffb347" class="mr-2">mdi-web</v-icon>
            <span class="pv-popover-title">TOP COUNTRIES</span>
          </div>
          <span class="pv-popover-total">{{ formattedTotal }}</span>
        </div>

        <div class="pv-divider"></div>

        <div v-if="topCountries.length > 0" class="pv-country-list">
          <div
            v-for="(item, idx) in topCountries"
            :key="item.code"
            class="pv-country-row"
          >
            <span class="pv-country-rank">{{ idx + 1 }}.</span>
            <img
              v-if="flagUrl(item.code)"
              :src="flagUrl(item.code)"
              :alt="item.code"
              class="pv-flag"
              loading="lazy"
            />
            <v-icon v-else x-small color="grey lighten-1" class="pv-flag-fallback">mdi-earth</v-icon>
            <span class="pv-country-name" :title="countryName(item.code)">
              {{ countryName(item.code) }}
            </span>
            <span class="pv-country-count">{{ formatCount(item.count) }}</span>
          </div>
        </div>

        <div v-else class="pv-empty caption grey--text text-center py-3">
          No country data yet
        </div>

        <template v-if="countries.length > 3">
          <div class="pv-divider"></div>
          <button
            type="button"
            class="pv-view-all-btn"
            @click.stop="openPinned"
          >
            Click to view all ({{ countries.length }})
          </button>
        </template>
      </div>
    </transition>

    <!-- Static Clicked Popover Card (Visitors by Country, 5 Scrollable) -->
    <transition name="pv-drop">
      <div
        v-if="pinnedOpen && !loading"
        class="pv-popover pv-popover--pinned"
        role="dialog"
        aria-label="Visitors by Country"
        @click.stop
      >
        <div class="pv-pinned-header">
          <div class="d-flex align-center" style="min-width: 0;">
            <v-icon size="20" color="#ffb347" class="mr-2 flex-shrink-0">mdi-web</v-icon>
            <div class="pv-pinned-heading">
              <div class="pv-pinned-title">Visitors by Country</div>
              <div class="pv-pinned-sub">
                {{ formattedTotal }} total {{ total === 1 ? 'view' : 'views' }}
              </div>
            </div>
          </div>
          <button
            type="button"
            class="pv-close-btn"
            aria-label="Close country breakdown"
            @click.stop="closeAll"
          >
            <v-icon small color="inherit">mdi-close</v-icon>
          </button>
        </div>

        <div class="pv-pinned-body">
          <div v-if="countries.length > 0" class="pv-pinned-list">
            <div
              v-for="(item, idx) in countries"
              :key="'pinned-' + item.code"
              class="pv-pinned-row"
              :title="`${countryName(item.code)}: ${formatCount(item.count)} (${countryPercent(item.count)}%)`"
            >
              <div
                class="pv-pinned-bar"
                :style="{ width: barWidthPercent(item.count) + '%' }"
              ></div>
              <span class="pv-pinned-rank">#{{ idx + 1 }}</span>
              <img
                v-if="flagUrl(item.code)"
                :src="flagUrl(item.code)"
                :alt="item.code"
                class="pv-flag pv-pinned-flag"
                loading="lazy"
              />
              <v-icon v-else x-small color="grey lighten-1" class="pv-flag-fallback pv-pinned-flag">mdi-earth</v-icon>
              <span class="pv-pinned-name">{{ countryName(item.code) }}</span>
              <span class="pv-pinned-pct">{{ countryPercent(item.count) }}%</span>
              <span class="pv-pinned-count">{{ formatCount(item.count) }}</span>
            </div>
          </div>

          <div v-else class="pv-empty caption grey--text text-center py-4">
            No country data yet
          </div>
        </div>
      </div>
    </transition>
  </div>
</template>

<script lang="ts">
import { Component, Vue } from 'vue-property-decorator';
import axios from 'axios';

interface CountryViewItem {
  code: string;
  count: number;
}

const LOCAL_VIEW_COOLDOWN_KEY = 'osumy_page_view_recorded_until_v1';
const VIEW_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours

const FALLBACK_COUNTRY_NAMES: Record<string, string> = {
  MY: 'Malaysia',
  SG: 'Singapore',
  ID: 'Indonesia',
  TH: 'Thailand',
  PH: 'Philippines',
  VN: 'Vietnam',
  BN: 'Brunei',
  US: 'United States',
  GB: 'United Kingdom',
  CA: 'Canada',
  AU: 'Australia',
  NZ: 'New Zealand',
  JP: 'Japan',
  KR: 'South Korea',
  CN: 'China',
  TW: 'Taiwan',
  HK: 'Hong Kong',
  DE: 'Germany',
  FR: 'France',
  NL: 'Netherlands',
  PL: 'Poland',
  RU: 'Russia',
  BR: 'Brazil',
  IN: 'India',
  XX: 'Unknown',
};

const PREVIEW_VIEWS = {
  total: 32,
  countries: [
    { code: 'MY', count: 14 },
    { code: 'US', count: 7 },
    { code: 'CN', count: 4 },
    { code: 'JP', count: 3 },
    { code: 'SG', count: 2 },
    { code: 'ID', count: 1 },
    { code: 'GB', count: 1 },
  ],
};

let regionDisplayNames: any = null;
try {
  const IntlAny = Intl as any;
  if (typeof Intl !== 'undefined' && IntlAny.DisplayNames) {
    regionDisplayNames = new IntlAny.DisplayNames(['en'], { type: 'region' });
  }
} catch (_) {
  regionDisplayNames = null;
}

@Component
class PageViewsWidget extends Vue {
  total = 0;
  countries: CountryViewItem[] = [];
  loading = true;
  hoverOpen = false;
  pinnedOpen = false;
  closeTimer: number | null = null;
  outsideClickHandler: ((e: MouseEvent) => void) | null = null;
  keyDownHandler: ((e: KeyboardEvent) => void) | null = null;

  get formattedTotal(): string {
    return this.formatCount(this.total);
  }

  get topCountries(): CountryViewItem[] {
    return this.countries.slice(0, 3);
  }

  get maxCountryCount(): number {
    return this.countries.reduce((max, item) => Math.max(max, Number(item.count) || 0), 1);
  }

  async mounted() {
    this.outsideClickHandler = (event: MouseEvent) => {
      if (this.$el && event.target && this.$el.contains(event.target as Node)) {
        return;
      }
      this.closeAll();
    };
    this.keyDownHandler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        this.closeAll();
      }
    };
    document.addEventListener('click', this.outsideClickHandler);
    document.addEventListener('keydown', this.keyDownHandler);

    if (
      this.$route &&
      this.$route.query &&
      (this.$route.query.previewViews !== undefined || this.$route.query.previewPp !== undefined)
    ) {
      this.total = PREVIEW_VIEWS.total;
      this.countries = PREVIEW_VIEWS.countries;
      this.loading = false;
      return;
    }

    await this.loadAndRecordView();
  }

  beforeDestroy() {
    if (this.closeTimer) {
      window.clearTimeout(this.closeTimer);
    }
    if (this.outsideClickHandler) {
      document.removeEventListener('click', this.outsideClickHandler);
    }
    if (this.keyDownHandler) {
      document.removeEventListener('keydown', this.keyDownHandler);
    }
  }

  private toViewsUrl(baseUrl: string): string {
    const clean = baseUrl.trim().replace(/\/+$/, '');
    if (!clean) return '';
    if (clean.endsWith('/views')) return clean;
    return `${clean}/views`;
  }

  private async resolveViewsUrl(): Promise<string> {
    const envViewsUrl = (process.env.VUE_APP_VIEWS_URL || '').trim();
    if (envViewsUrl) return envViewsUrl;

    const envBaseUrl = (process.env.VUE_APP_PP_RECORDS_URL || '').trim();
    if (envBaseUrl) return this.toViewsUrl(envBaseUrl);

    try {
      const cfgUrl = `${process.env.BASE_URL || '/'}data/pp-records.json`;
      const cfgRes = await axios.get(cfgUrl, { timeout: 8000 });
      const cfg = cfgRes.data || {};
      if (typeof cfg.viewsApiUrl === 'string' && cfg.viewsApiUrl.trim()) {
        return cfg.viewsApiUrl.trim();
      }
      if (typeof cfg.apiUrl === 'string' && cfg.apiUrl.trim()) {
        return this.toViewsUrl(cfg.apiUrl);
      }
    } catch (_) {
      // Ignore config read failure
    }

    return '';
  }

  async loadAndRecordView() {
    this.loading = true;
    const url = await this.resolveViewsUrl();
    if (!url) {
      this.loading = false;
      return;
    }

    let withinCooldown = Boolean(typeof navigator !== 'undefined' && (navigator as any).webdriver);
    const now = Date.now();
    if (!withinCooldown) {
      try {
        const until = parseInt(window.localStorage.getItem(LOCAL_VIEW_COOLDOWN_KEY) || '0', 10);
        withinCooldown = Number.isFinite(until) && until > now;
      } catch (_) {
        withinCooldown = false;
      }
    }

    try {
      const res = withinCooldown
        ? await axios.get(url, { timeout: 8000 })
        : await axios.post(url, null, { timeout: 8000 });

      const data = res.data || {};
      this.total = Number(data.total) || 0;
      this.countries = Array.isArray(data.countries) ? data.countries : [];

      if (!withinCooldown) {
        try {
          window.localStorage.setItem(LOCAL_VIEW_COOLDOWN_KEY, String(now + VIEW_COOLDOWN_MS));
        } catch (_) {
          // Ignore storage quota / private mode
        }
      }
    } catch (_) {
      // Keep default 0 gracefully
    } finally {
      this.loading = false;
    }
  }

  onMouseEnter() {
    if (this.closeTimer) {
      window.clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    if (!this.pinnedOpen) {
      this.hoverOpen = true;
    }
  }

  onMouseLeave() {
    if (this.pinnedOpen) return;
    if (this.closeTimer) {
      window.clearTimeout(this.closeTimer);
    }
    this.closeTimer = window.setTimeout(() => {
      this.hoverOpen = false;
    }, 140);
  }

  togglePinned() {
    if (this.closeTimer) {
      window.clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    if (this.pinnedOpen) {
      this.closeAll();
    } else {
      this.pinnedOpen = true;
      this.hoverOpen = false;
    }
  }

  openPinned() {
    if (this.closeTimer) {
      window.clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    this.pinnedOpen = true;
    this.hoverOpen = false;
  }

  closeAll() {
    if (this.closeTimer) {
      window.clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    this.pinnedOpen = false;
    this.hoverOpen = false;
  }

  countryPercent(count: number): number {
    if (this.total <= 0) return 0;
    return Math.round(((Number(count) || 0) / this.total) * 100);
  }

  barWidthPercent(count: number): number {
    const val = Number(count) || 0;
    if (val <= 0) return 0;
    return Math.min(100, Math.max(4, (val / this.maxCountryCount) * 100));
  }

  flagUrl(code: string): string {
    const clean = (code || '').toUpperCase();
    if (!/^[A-Z]{2}$/.test(clean) || clean === 'XX') return '';
    const first = (0x1f1e6 + (clean.charCodeAt(0) - 65)).toString(16);
    const second = (0x1f1e6 + (clean.charCodeAt(1) - 65)).toString(16);
    return `https://osu.ppy.sh/assets/images/flags/${first}-${second}.svg`;
  }

  countryName(code: string): string {
    const clean = (code || '').toUpperCase();
    if (clean === 'XX' || !/^[A-Z]{2}$/.test(clean)) return 'Unknown';
    if (regionDisplayNames) {
      try {
        const name = regionDisplayNames.of(clean);
        if (name && name !== clean) return name;
      } catch (_) {
        // Fallback below
      }
    }
    return FALLBACK_COUNTRY_NAMES[clean] || clean;
  }

  formatCount(num: number): string {
    return Math.round(Number(num) || 0).toLocaleString('en-US');
  }
}

export default PageViewsWidget;
</script>

<style lang="scss" scoped>
.pv-root {
  position: relative;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
}

.pv-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 5px 14px;
  border-radius: 4px;
  background: #1e1e1e;
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #ffffff;
  cursor: pointer;
  outline: none;
  font-variant-numeric: tabular-nums;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4);
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.pv-pill:hover,
.pv-pill--active {
  border-color: rgba(255, 179, 71, 0.65);
  background: #272727;
}

.pv-count {
  font-size: 0.84rem;
  font-weight: 500;
  color: #ffffff;
  line-height: 1;
}

.pv-label {
  font-size: 0.8rem;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.62);
  line-height: 1;
}

/* DOWNWARD POPOVER (MATTE MATERIAL SURFACE) */
.pv-popover {
  position: absolute;
  top: calc(100% + 8px);
  left: 50%;
  transform: translateX(-50%);
  width: 264px;
  max-width: calc(100vw - 32px);
  background: #1e1e1e;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 4px;
  padding: 0;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.62);
  z-index: 4;
  font-variant-numeric: tabular-nums;
}

.pv-popover::before {
  content: '';
  position: absolute;
  top: -10px;
  left: 0;
  right: 0;
  height: 10px;
}

.pv-popover-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  background: #272727;
  border-radius: 4px 4px 0 0;
}

.pv-popover-title {
  font-size: 0.72rem;
  font-weight: 500;
  letter-spacing: 0.5px;
  color: rgba(255, 255, 255, 0.9);
}

.pv-popover-total {
  font-size: 0.76rem;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.56);
}

.pv-divider {
  height: 1px;
  background: rgba(255, 255, 255, 0.08);
  margin: 0;
}

.pv-country-list {
  display: flex;
  flex-direction: column;
}

.pv-country-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.pv-country-row:last-child {
  border-bottom: none;
}

.pv-country-rank {
  width: 18px;
  font-size: 0.74rem;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.5);
  text-align: right;
  flex-shrink: 0;
}

.pv-flag {
  width: 20px;
  height: 15px;
  object-fit: cover;
  border-radius: 2px;
  flex-shrink: 0;
}

.pv-flag-fallback {
  width: 20px;
  flex-shrink: 0;
}

.pv-country-name {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 0.8rem;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.92);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pv-country-count {
  font-size: 0.8rem;
  font-weight: 500;
  color: #ffffff;
  flex-shrink: 0;
}

.pv-view-all-btn {
  display: block;
  width: 100%;
  padding: 7px 12px;
  background: transparent;
  border: none;
  color: rgba(255, 255, 255, 0.6);
  font-size: 0.74rem;
  font-weight: 500;
  text-align: center;
  cursor: pointer;
  outline: none;
  transition: color 0.15s ease, background-color 0.15s ease;
}

.pv-view-all-btn:hover {
  color: #ffb347;
  background: rgba(255, 255, 255, 0.04);
}

/* DOWNWARD DROP TRANSITION */
.pv-drop-enter-active,
.pv-drop-leave-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}

.pv-drop-enter,
.pv-drop-leave-to {
  opacity: 0;
  transform: translate(-50%, -4px);
}

/* STATIC CLICKED POPOVER (VISITORS BY COUNTRY, 5 FLAT SCROLLABLE ROWS) */
.pv-popover--pinned {
  width: 316px;
  max-width: calc(100vw - 28px);
  padding: 0;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: #1e1e1e;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.68);
  z-index: 4;
}

.pv-pinned-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 9px 12px;
  background: #272727;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 4px 4px 0 0;
}

.pv-pinned-heading {
  min-width: 0;
}

.pv-pinned-title {
  font-size: 0.84rem;
  font-weight: 500;
  color: #ffffff;
  line-height: 1.2;
}

.pv-pinned-sub {
  font-size: 0.7rem;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.56);
  line-height: 1.25;
  margin-top: 1px;
}

.pv-close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: none;
  background: transparent;
  color: rgba(255, 255, 255, 0.6);
  cursor: pointer;
  outline: none;
  flex-shrink: 0;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.pv-close-btn:hover {
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
}

.pv-pinned-body {
  padding: 0;
}

.pv-pinned-list {
  display: flex;
  flex-direction: column;
  /* Exactly 5 flat rows visible (5 * 34px = 170px), scrollable beyond 5 */
  max-height: 170px;
  overflow-y: auto;
}

.pv-pinned-list::-webkit-scrollbar {
  width: 6px;
}

.pv-pinned-list::-webkit-scrollbar-track {
  background: #1a1a1a;
}

.pv-pinned-list::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.2);
  border-radius: 3px;
}

.pv-pinned-list::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 179, 71, 0.7);
}

.pv-pinned-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 9px;
  height: 34px;
  min-height: 34px;
  padding: 0 12px;
  overflow: hidden;
  background: transparent;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
  flex-shrink: 0;
  box-sizing: border-box;
}

.pv-pinned-row:last-child {
  border-bottom: none;
}

.pv-pinned-bar {
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  background: rgba(255, 179, 71, 0.12);
  border-bottom: 2px solid rgba(255, 179, 71, 0.55);
  pointer-events: none;
  z-index: 0;
  transition: width 0.2s ease;
}

.pv-pinned-rank,
.pv-pinned-flag,
.pv-pinned-name,
.pv-pinned-pct,
.pv-pinned-count {
  position: relative;
  z-index: 1;
}

.pv-pinned-rank {
  min-width: 22px;
  font-size: 0.74rem;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.5);
  flex-shrink: 0;
}

.pv-pinned-name {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 0.8rem;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.92);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pv-pinned-pct {
  font-size: 0.72rem;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.56);
  flex-shrink: 0;
}

.pv-pinned-count {
  min-width: 18px;
  text-align: right;
  font-size: 0.8rem;
  font-weight: 500;
  color: #ffffff;
  flex-shrink: 0;
}
</style>
