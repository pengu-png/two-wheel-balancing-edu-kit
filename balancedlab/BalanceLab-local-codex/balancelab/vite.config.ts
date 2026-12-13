import { cpSync } from 'node:fs';
import { dirname } from 'node:path';
import { createRequire } from 'node:module';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
const compiler = dirname(createRequire(import.meta.url).resolve('@yowasp/clang'));
export default defineConfig({plugins:[react(),tailwindcss(),{
  name:'local-clang-assets',
  configureServer(server) {
    server.middlewares.use((req,_res,next)=>{
      if (req.url && /^\/compiler\/(bundle\.js|llvm\.core[234]?\.wasm|llvm-resources\.tar)$/.test(req.url)) {
        req.url = req.url.replace('/compiler/', '/node_modules/@yowasp/clang/gen/');
      }
      next();
    });
  },
  writeBundle(options) {
    cpSync(compiler, (options.dir ?? 'dist')+'/compiler', {recursive:true});
  },
}],base:'./',build:{rollupOptions:{output:{manualChunks:{charts:['recharts']}}}}});
