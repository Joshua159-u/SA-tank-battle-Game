import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

function readGitBuildId() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim() || 'dev';
  } catch (_) {
    return 'dev';
  }
}

const requestedBuildId = process.env.VITE_APP_BUILD;
const buildId = requestedBuildId && requestedBuildId !== 'dev'
  ? requestedBuildId
  : readGitBuildId();

function devVersionPlugin() {
  return {
    name: 'sa-tank-battle-dev-version',
    configureServer(server) {
      server.middlewares.use('/version.txt', (_req, res, next) => {
        const latestBuild = readGitBuildId();
        if (!latestBuild || latestBuild === 'dev') return next();
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.end(latestBuild);
      });
    }
  };
}

export default {
  define: {
    'import.meta.env.VITE_APP_BUILD': JSON.stringify(buildId)
  },
  plugins: [devVersionPlugin()],
  server: { host: '0.0.0.0' },
  preview: { host: '0.0.0.0' },
  build: {
    rollupOptions: {
      input: {
        main: resolve(process.cwd(), 'index.html'),
        accountVerify: resolve(process.cwd(), 'account-verify.html'),
        accountReset: resolve(process.cwd(), 'account-reset.html')
      }
    }
  }
};
