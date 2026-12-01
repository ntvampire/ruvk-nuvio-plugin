const fs = require('fs');
const path = require('path');

function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnv();

if (!process.env.TMDB_API_KEY) {
  console.error('TMDB_API_KEY is missing. Copy .env.example to .env and set TMDB_API_KEY.');
  process.exit(1);
}

globalThis.TMDB_API_KEY = process.env.TMDB_API_KEY;
globalThis.SCRAPER_SETTINGS = { maxQuality: '4k', serverPreset: 'auto', onlyRuByTrackers: true };

const rutube = require('./providers/rutube.js');
const vkvideo = require('./providers/vkvideo.js');
const jacred = require('./providers/jacred.js');

async function runCase(label, tmdbId, mediaType, season, episode) {
  console.log(`\n=== ${label} (tmdb=${tmdbId}, type=${mediaType}${season ? ` S${season}E${episode}` : ''}) ===`);
  const t0 = Date.now();
  const [rtStreams, vkStreams, jrStreams] = await Promise.all([
    rutube.getStreams(tmdbId, mediaType, season, episode),
    vkvideo.getStreams(tmdbId, mediaType, season, episode),
    jacred.getStreams(tmdbId, mediaType, season, episode)
  ]);
  const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
  console.log(
    `Elapsed: ${elapsed}s | Rutube: ${rtStreams.length} | VK Video: ${vkStreams.length} | JacRed: ${jrStreams.length}`
  );

  for (const s of [...rtStreams.slice(0, 2), ...vkStreams.slice(0, 2), ...jrStreams.slice(0, 3)]) {
    console.log(`- (${s.quality}${s.size ? ' • ' + s.size : ''}) ${s.name}`);
    console.log(`  url: ${s.url.slice(0, 100)}${s.url.length > 100 ? '...' : ''}${s.infoHash ? ` | hash=${s.infoHash}` : ''}`);
  }
}

async function main() {
  await runCase('Movie: Inception (TMDB)', '27205', 'movie');
  await runCase('Movie: Inception (IMDb)', 'tt1375666', 'movie');
  await runCase('Movie: Dune 1984 (strictYear)', '841', 'movie');
  await runCase('Movie: Dune 2021 (strictYear)', '438631', 'movie');
  await runCase('Movie: Steps 2026 (Animation)', '1595124', 'movie');
  await runCase('Movie: The Gentlemen (2019/2020)', '522627', 'movie');
  await runCase('TV: Breaking Bad S01E01', '1396', 'tv', 1, 1);

  const settingsLayout = await jacred.onSettings();
  console.log('\nJacRed onSettings items:', settingsLayout.length);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
