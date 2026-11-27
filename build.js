const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const srcDir = path.join(__dirname, 'src');
const outDir = path.join(__dirname, 'providers');
const PROVIDERS = ['rutube', 'vkvideo'];

async function buildProvider(name) {
  const entry = path.join(srcDir, name, 'index.js');
  const outFile = path.join(outDir, `${name}.js`);

  if (!fs.existsSync(entry)) {
    throw new Error(`Missing entry point: ${entry}`);
  }

  await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    outfile: outFile,
    format: 'cjs',
    platform: 'neutral',
    target: 'es2016',
    minify: false,
    sourcemap: false,
    banner: {
      js: `/**\n * ${name} - Nuvio provider (Ru-VK-Tube)\n * Built: ${new Date().toISOString()}\n */`
    },
    logLevel: 'warning'
  });

  const stats = fs.statSync(outFile);
  console.log(`Built providers/${name}.js (${(stats.size / 1024).toFixed(1)} KB)`);
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const args = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  const targets = args.length > 0 ? args : PROVIDERS;

  for (const name of targets) {
    await buildProvider(name);
  }
}

main().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});
