<template>
  <v-footer :fixed="isFixedHome" :absolute="!isFixedHome" app padless>
    <v-card flat tile width="100%" class="lighten-1 text-center">
      <v-card-text class="py-2">
        <v-btn class="mx-2 mx-sm-4 white--text" icon href="https://twitter.com/osumalaysia" target="_blank"><v-icon size="22px">mdi-twitter</v-icon></v-btn>
        <v-btn class="mx-2 mx-sm-4 white--text" icon href="https://discord.gg/Yzu3qUACaY" target="_blank">
          <svg style="width:22px;height:22px" viewBox="0 0 24 24">
            <path fill="currentColor" d="M19.27 5.33C17.94 4.71 16.5 4.26 15 4a.09.09 0 0 0-.07.03c-.18.33-.39.76-.53 1.09a16.09 16.09 0 0 0-4.8 0c-.14-.34-.35-.76-.54-1.09c-.01-.02-.04-.03-.07-.03c-1.5.26-2.93.71-4.27 1.33c-.01 0-.02.01-.03.02c-2.72 4.07-3.47 8.03-3.1 11.95c0 .02.01.04.03.05c1.8 1.32 3.53 2.12 5.24 2.65c.03.01.06 0 .07-.02c.4-.55.76-1.13 1.07-1.74c.02-.04 0-.08-.04-.09c-.57-.22-1.11-.48-1.64-.78c-.04-.02-.04-.08-.01-.11c.11-.08.22-.17.33-.25c.02-.02.05-.02.07-.01c3.44 1.57 7.15 1.57 10.55 0c.02-.01.05-.01.07.01c.11.09.22.17.33.26c.04.03.04.09-.01.11c-.52.31-1.07.56-1.64.78c-.04.01-.05.06-.04.09c.32.61.68 1.19 1.07 1.74c.03.01.06.02.09.01c1.72-.53 3.45-1.33 5.25-2.65c.02-.01.03-.03.03-.05c.44-4.53-.73-8.46-3.1-11.95c-.01-.01-.02-.02-.04-.02zM8.52 14.91c-1.03 0-1.89-.95-1.89-2.12s.84-2.12 1.89-2.12c1.06 0 1.9.96 1.89 2.12c0 1.17-.84 2.12-1.89 2.12zm6.97 0c-1.03 0-1.89-.95-1.89-2.12s.84-2.12 1.89-2.12c1.06 0 1.9.96 1.89 2.12c0 1.17-.83 2.12-1.89 2.12z" />
          </svg>
        </v-btn>
        <v-btn class="mx-2 mx-sm-4 white--text" icon href="https://www.youtube.com/@osumys" target="_blank"><v-icon size="22px">mdi-youtube</v-icon></v-btn>
        <v-btn class="mx-2 mx-sm-4 white--text" icon href="https://www.facebook.com/groups/osumalaysia" target="_blank"><v-icon size="22px">mdi-facebook</v-icon></v-btn>
        <v-btn class="mx-2 mx-sm-4 white--text" icon href="https://chiyuu.me" target="_blank"><v-icon size="22px">mdi-web</v-icon></v-btn>
      </v-card-text>

      <v-divider></v-divider>

      <v-card-text class="pt-2 pb-0 caption">
        ({{ new Date().getFullYear() }}) Contact qrizzy on Discord if any errors occur.
      </v-card-text>

      <v-card-text class="pt-0 pb-2 caption">
        Cloned from <strong>hallowatcher</strong>'s repo | Modified by <strong>Chiyuu</strong>
      </v-card-text>
    </v-card>
  </v-footer>
</template>

<script lang="ts">
  import { Component, Vue } from 'vue-property-decorator';

  @Component
  class Footer extends Vue {
    get isHome(): boolean {
      return this.$route.name === 'Home' || this.$route.path === '/';
    }

    get isFixedHome(): boolean {
      return this.isHome && Boolean(this.$vuetify && this.$vuetify.breakpoint && this.$vuetify.breakpoint.lgAndUp);
    }
  }

  export default Footer;
</script>
