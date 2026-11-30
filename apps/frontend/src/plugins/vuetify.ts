import Vue from 'vue';
import Vuetify from 'vuetify/lib';

Vue.use(Vuetify);

export default new Vuetify({
  theme: {
    dark: true,
    themes: {
      dark: {
        primary: '#ffb347',
        secondary: '#ff9f1c',
        accent: '#fed673',
      },
    },
  },
});
