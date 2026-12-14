/**
 * Cross-platform Nx runner that enables OpenSSL legacy provider on Node >= 17
 * so Webpack 4 / Vue CLI 4.5 builds and tests work natively on Node 18/20/24+.
 */
const { spawnSync } = require('child_process');
const path = require('path');

const majorVersion = parseInt(process.versions.node.split('.')[0], 10);
const env = { ...process.env };

if (majorVersion >= 17) {
  const existing = env.NODE_OPTIONS || '';
  if (!existing.includes('--openssl-legacy-provider')) {
    env.NODE_OPTIONS = existing
      ? `${existing} --openssl-legacy-provider`
      : '--openssl-legacy-provider';
  }
}

const nxBin = require.resolve('@nrwl/cli/bin/nx.js', {
  paths: [path.resolve(__dirname, '..')],
});

const result = spawnSync(process.execPath, [nxBin, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env,
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

process.exit(typeof result.status === 'number' ? result.status : 0);
