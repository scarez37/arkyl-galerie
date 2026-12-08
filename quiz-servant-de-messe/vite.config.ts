import { fileURLToPath, URL } from 'node:url'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  // Les variables VITE_* viennent du fichier .env.local, de l'environnement de l'hébergeur (Vercel) ou du shell
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const supabaseConfigured = /^https?:\/\//.test((env.VITE_SUPABASE_URL ?? '').trim()) && (env.VITE_SUPABASE_ANON_KEY ?? '').trim().length > 20
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    define: {
      // ANTI-TRICHE : la banque de questions embarquée (avec ses bonnes réponses) ne sert qu'au mode démonstration
      // hors ligne. Dès qu'un projet Supabase est configuré, elle est retirée du site publié : les questions et les
      // réponses restent sur le serveur. (Les tests unitaires, mode « test », en ont besoin.)
      __LOCAL_BANK__: JSON.stringify(mode === 'test' || !supabaseConfigured),
    },
    build: { sourcemap: false, chunkSizeWarningLimit: 700 },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
    },
  }
})
