import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ command, mode }) => {
  const root = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '');
  // Proxy settings are local only; production output is independent of .env.local.
  const local = command === 'serve' ? loadEnv(mode, root, ['DEV_', 'HMR_']) : {};
  const privateDirs = ['artifacts', 'data', 'shots', '.venv', '.git', '.agents', '.claude', '.codex', '.aws'];
  const hmr = {
    ...(local.HMR_HOST ? { host: local.HMR_HOST } : {}),
    ...(local.HMR_PROTOCOL ? { protocol: local.HMR_PROTOCOL } : {}),
    ...(local.HMR_CLIENT_PORT ? { clientPort: Number(local.HMR_CLIENT_PORT) } : {}),
  };

  return {
    base: '/',
    server: {
      host: local.DEV_HOST || '127.0.0.1',
      port: Number(local.DEV_PORT) || 5194,
      strictPort: true,
      allowedHosts: (local.DEV_ALLOWED_HOSTS || '').split(',').map((host) => host.trim()).filter(Boolean),
      hmr: Object.keys(hmr).length ? hmr : true,
      fs: {
        strict: true,
        allow: ['.'],
        deny: ['**/.env', '**/.env.*', '**/*.{crt,pem,key}', `${root}/sign.glb`, `${root}/crest.glb`, `${root}/sign.jpg`, `${root}/pocket-city/work/**`, ...privateDirs.map((dir) => `${root}/${dir}/**`)],
      },
      watch: { ignored: privateDirs.map((dir) => `**/${dir}/**`) },
    },
    preview: { host: '127.0.0.1', port: 5195, strictPort: true },
    build: { outDir: 'dist', emptyOutDir: true },
  };
});
