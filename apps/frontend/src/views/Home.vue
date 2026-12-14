<template>
  <div class="home">
    <section class="home-hero">
      <div class="home-hero-overlay">
        <div class="home-hero-grid">
          <div class="home-hero-spacer"></div>

          <div class="home-hero-main d-flex flex-column align-center justify-center px-4">
            <h1 class="white--text mb-2 text-h4 text-sm-h3 text-md-h2 font-weight-light text-center">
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
                  About
                </v-btn>
              </div>
            </div>
          </div>

          <div class="home-hero-sidebar">
            <PpRecordsSidebar />
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style lang="scss" scoped>
.home {
  margin: -12px;
  overflow-x: hidden;
}

.home-hero {
  position: relative;
  min-height: calc(100vh - 172px);
  background-image: url('../assets/bg.jpg');
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  display: flex;
}

.home-hero-overlay {
  width: 100%;
  min-height: inherit;
  background: rgba(0, 0, 0, 0.78);
  display: flex;
  align-items: center;
  padding: 24px 28px;
}

.home-hero-grid {
  width: 100%;
  display: grid;
  grid-template-columns: 1fr 370px;
  align-items: center;
  gap: 24px;
}

.home-hero-spacer {
  display: none;
}

.home-hero-main {
  min-width: 0;
}

.home-hero-sidebar {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  width: 100%;
}

@media (min-width: 1500px) {
  .home-hero-spacer {
    display: block;
  }

  .home-hero-grid {
    grid-template-columns: minmax(120px, 1fr) minmax(auto, 740px) minmax(380px, 1fr);
  }
}

@media (max-width: 959px) {
  .home-hero {
    min-height: calc(100vh - 48px);
  }

  .home-hero-overlay {
    align-items: flex-start;
    padding: 36px 16px 32px;
  }

  .home-hero-grid {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 28px;
  }

  .home-hero-sidebar {
    justify-content: center;
  }
}
</style>

<script lang="ts">
import { Component, Vue } from 'vue-property-decorator';
import PpRecordsSidebar from '../components/PpRecordsSidebar.vue';

const VOTING_CLOSE_DATE = new Date('2026-12-30T23:59:59+08:00');

@Component({
  components: {
    PpRecordsSidebar,
  },
})
export default class Home extends Vue {
  get hasVotingEnded(): boolean {
    return new Date() > VOTING_CLOSE_DATE;
  }
}
</script>
