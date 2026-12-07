import { resolve } from 'node:path';

export default {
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
