import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages hosts this project under /NSS-jee/; local dev keeps using /.
export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react()],
})
