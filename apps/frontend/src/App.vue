<template>
  <v-app>
    <Header />

    <v-main :class="{ 'home-desktop-main': isHomeDesktop }">
      <v-container fluid :class="{ 'home-desktop-container': isHomeDesktop }">
        <router-view />
      </v-container>
    </v-main>

    <Footer />
  </v-app>
</template>

<style lang="scss">
  .logo {
    height: 60%;
    width: auto;
  }

  .home-desktop-main {
    height: 100vh;
    max-height: 100vh;
    overflow: hidden;
  }

  .home-desktop-main > .v-main__wrap {
    height: 100%;
    overflow: hidden;
  }

  .home-desktop-container {
    padding: 0 !important;
    height: 100%;
  }
</style>

<script lang="ts">
  import { Component, Vue } from 'vue-property-decorator';
  import Header from './components/Header.vue';
  import Footer from './components/Footer.vue';

  @Component({
    components: {
      Header,
      Footer
    }
  })
  class App extends Vue {
    get isHomeDesktop(): boolean {
      const isHome = this.$route.name === 'Home' || this.$route.path === '/';
      return isHome && Boolean(this.$vuetify && this.$vuetify.breakpoint && this.$vuetify.breakpoint.lgAndUp);
    }
  }

  export default App;
</script>
