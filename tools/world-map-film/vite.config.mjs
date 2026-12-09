// Dev server for the hero film recording tool. Not part of the public site.
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../..', import.meta.url));

export default {
  root: fileURLToPath(new URL('.', import.meta.url)),
  logLevel: 'warn',
  server: {
    host: '127.0.0.1',
    port: Number(process.env.PORT ?? 7140),
    strictPort: false,
    fs: { allow: [repo] },
  },
};
