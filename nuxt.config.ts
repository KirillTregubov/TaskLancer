import tailwindcss from '@tailwindcss/vite'

import pkg from './package.json' with { type: 'json' }

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: ['@nuxt/eslint', '@vueuse/nuxt'],
  imports: {
    presets: [
      {
        from: 'vue-sonner',
        imports: ['toast'],
      },
    ],
  },
  devtools: { enabled: true },
  css: ['~/assets/css/index.css'],
  runtimeConfig: {
    public: {
      repo: pkg.repository.url,
    },
  },
  future: {
    // Opt in to Nuxt 5 defaults ahead of the upgrade.
    compatibilityVersion: 5,
  },
  experimental: {
    // Offer project tools to browser agents (see useProjectAgentTools). There is one page, so
    // Nuxt's `navigate` tool has nothing to offer.
    webmcp: { navigate: false },
  },
  compatibilityDate: '2026-12-14',
  vite: {
    plugins: [tailwindcss()],
  },
  typescript: {
    // The build script checks types separately before prerendering.
    typeCheck: 'dev',
  },
  eslint: {
    config: {
      nuxt: { sortConfigKeys: true },
      // Type-aware rules, such as catching unhandled promises.
      typescript: { tsconfigPath: './tsconfig.json' },
    },
  },
})
