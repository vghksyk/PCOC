import { defineConfig } from 'vite';
import { resolve } from 'node:path';
export default defineConfig({
  base:'/PCOC/',
  build:{rollupOptions:{input:{main:resolve(import.meta.dirname,'index.html'),redirect:resolve(import.meta.dirname,'redirect.html')}}}
});
