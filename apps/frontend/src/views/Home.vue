<template>
  <div class="home">
    <section class="home-hero">
      <div class="home-hero-overlay">
        <div class="home-hero-grid">
          <div class="home-hero-left">
            <DailyPerformanceSidebar />
          </div>

          <div class="home-hero-main d-flex flex-column align-center justify-center px-3">
            <h1 class="white--text mb-2 text-h4 text-sm-h3 text-xl-h2 font-weight-light text-center">
              osu! Malaysia Top 15 Players 2026
            </h1>
            <div class="white--text subtitle-1 text-center mb-1">
              Past year results &amp; 2026 Top 15 results showcase
            </div>
            <div class="grey--text subtitle-2 mb-4 text-center">
              {{ hasVotingEnded ? '2026 voting has closed — results coming soon!' : '2026 voting is hosted at omy.sh145.site' }}
            </div>

            <div class="d-flex flex-column flex-sm-row flex-wrap mt-3 align-center justify-center">
              <v-btn
                v-if="!hasVotingEnded"
                large
                color="#ffb347"
                light
                class="mb-2 mb-sm-0 font-weight-bold text-none"
                href="https://omy.sh145.site"
                target="_blank"
                rel="noopener noreferrer"
              >
                Vote at omy.sh145.site
                <v-icon right small>mdi-open-in-new</v-icon>
              </v-btn>

              <v-btn
                v-else
                large
                to="/past#2026"
                color="#ffb347"
                light
                class="mb-2 mb-sm-0 font-weight-bold text-none"
              >
                View 2026 Results
              </v-btn>

              <div class="d-flex align-center justify-center">
                <v-btn large to="/past" class="ml-sm-3" text>
                  Past results
                </v-btn>

                <v-btn large to="/about" class="ml-2 ml-sm-3" text>
                  About voting
                </v-btn>
              </div>
            </div>

            <div class="mt-4">
              <PageViewsWidget />
            </div>
          </div>

          <div class="home-hero-right">
            <PpRecordsSidebar />
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style lang="scss" scoped>
.home {
  margin: 0;
  height: 100%;
  overflow: hidden;
}

.home-hero {
  position: relative;
  height: 100%;
  min-height: 0;
  background-image: url('../assets/bg.jpg');
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  display: flex;
  overflow: hidden;
}

.home-hero-overlay {
  width: 100%;
  height: 100%;
  min-height: 0;
  background: rgba(0, 0, 0, 0.78);
  display: flex;
  align-items: center;
  padding: 14px 20px;
}

.home-hero-grid {
  width: 100%;
  height: 100%;
  max-height: 100%;
  display: grid;
  grid-template-columns: 320px minmax(280px, 1fr) 335px;
  align-items: center;
  gap: 18px;
}

.home-hero-left {
  position: relative;
  z-index: 1;
  display: flex;
  justify-content: flex-start;
  align-items: center;
  width: 100%;
  height: 100%;
  max-height: 100%;
  min-height: 0;
}

.home-hero-main {
  min-width: 0;
  position: relative;
  z-index: 3;
}

.home-hero-right {
  position: relative;
  z-index: 1;
  display: flex;
  justify-content: flex-end;
  align-items: center;
  width: 100%;
  height: 100%;
  max-height: 100%;
  min-height: 0;
}

@media (min-width: 1500px) {
  .home-hero-overlay {
    padding: 16px 26px;
  }

  .home-hero-grid {
    grid-template-columns: 350px minmax(400px, 1fr) 360px;
    gap: 24px;
  }
}

@media (max-width: 1263px) {
  .home {
    margin: -12px;
    height: auto;
    overflow: visible;
    overflow-x: hidden;
  }

  .home-hero {
    height: auto;
    min-height: calc(100vh - 48px);
    overflow: visible;
  }

  .home-hero-overlay {
    height: auto;
    align-items: flex-start;
    padding: 32px 20px 28px;
  }

  .home-hero-grid {
    height: auto;
    max-height: none;
    grid-template-columns: 1fr 1fr;
    gap: 24px 18px;
    max-width: 960px;
    margin: 0 auto;
    align-items: start;
  }

  .home-hero-main {
    grid-column: 1 / -1;
    order: 1;
  }

  .home-hero-left {
    height: auto;
    max-height: none;
    order: 2;
    justify-content: center;
  }

  .home-hero-right {
    height: auto;
    max-height: none;
    order: 3;
    justify-content: center;
  }
}

@media (max-width: 767px) {
  .home-hero-overlay {
    padding: 28px 14px 24px;
  }

  .home-hero-grid {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 22px;
  }
}
</style>

<script lang="ts">
import { Component, Vue } from 'vue-property-decorator';
import DailyPerformanceSidebar from '../components/DailyPerformanceSidebar.vue';
import PageViewsWidget from '../components/PageViewsWidget.vue';
import PpRecordsSidebar from '../components/PpRecordsSidebar.vue';

const VOTING_CLOSE_DATE = new Date('2026-12-30T23:59:59+08:00');

@Component({
  components: {
    DailyPerformanceSidebar,
    PageViewsWidget,
    PpRecordsSidebar,
  },
})
class Home extends Vue {
  get hasVotingEnded(): boolean {
    return new Date() > VOTING_CLOSE_DATE;
  }
}

export default Home;
</script>
