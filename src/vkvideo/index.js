import { cleanHtmlEntities, readResponseText } from '../shared/encoding.js';
import {
  appendUniqueStreams,
  buildEpisodeQueries,
  buildMovieQueries,
  buildStreamResult,
  calculateEpisodeScore,
  calculateMovieScore,
  detectVoiceover,
  getMaxSupportedHeight,
  getTitleYearTokens,
  hasStopWordsOrCam,
  isEpisodeMatch,
  isMovieYearMatch,
  isTitleRelevant,
  isValidDuration,
  shouldStopEarly
} from '../shared/matcher.js';
import { getSettings, onSettings } from '../shared/settings.js';
import { DEFAULT_USER_AGENT, fetchTmdbContext } from '../shared/tmdb.js';

const VK_ENDPOINT = 'https://vk.com/al_video.php';
const VK_PLAY_HEADERS = {
  'User-Agent': DEFAULT_USER_AGENT,
  Referer: 'https://vk.com/'
};
const MAX_SOURCES = 6;

function parseDurationString(raw) {
  const str = String(raw || '').trim();
  if (/^\d+$/.test(str)) {
    const num = parseInt(str, 10);
    return num > 0 ? num : 0;
  }
  const parts = str.split(':').map((p) => parseInt(p.trim(), 10));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function parseRussianDurationText(text) {
  let total = 0;
  const h = String(text || '').match(/(\d+)\s*(?:час|ч)/);
  if (h) total += parseInt(h[1], 10) * 3600;
  const m = String(text || '').match(/(\d+)\s*(?:мин|м)/);
  if (m) total += parseInt(m[1], 10) * 60;
  const s = String(text || '').match(/(\d+)\s*(?:сек|с)/);
  if (s) total += parseInt(s[1], 10);
  return total;
}

async function postVk(params) {
  const body = Object.keys(params)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`)
    .join('&');

  try {
    const resp = await fetch(VK_ENDPOINT, {
      method: 'POST',
      headers: {
        'User-Agent': DEFAULT_USER_AGENT,
        Referer: VK_ENDPOINT,
        'X-Requested-With': 'XMLHttpRequest',
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8'
      },
      body
    });
    if (!resp.ok) return null;
    const text = await readResponseText(resp, 'windows-1251');
    return JSON.parse(text);
  } catch (err) {
    console.error('[VK Video] Request error:', err && err.message ? err.message : err);
    return null;
  }
}

function parseSearchPayload(root) {
  const items = [];
  try {
    const payload = root && Array.isArray(root.payload) ? root.payload : null;
    if (!payload || payload.length < 2 || !Array.isArray(payload[1]) || payload[1].length < 3) {
      return items;
    }
    const dataObj = payload[1][2];
    const list = dataObj && Array.isArray(dataObj.list) ? dataObj.list : [];

    for (let i = 0; i < list.length; i++) {
      const arr = list[i];
      if (!Array.isArray(arr) || arr.length < 4) continue;
      const oid = String(arr[0]);
      const id = String(arr[1]);
      const title = cleanHtmlEntities(arr[3]);
      if (!title) continue;

      let durationSec = 0;
      if (arr.length > 19 && typeof arr[19] === 'number') {
        durationSec = arr[19];
      }
      if (durationSec === 0 && arr.length > 5 && arr[5] != null) {
        durationSec = parseDurationString(arr[5]);
      }
      if (durationSec === 0 && arr.length > 14 && arr[14] && typeof arr[14] === 'object' && arr[14].duration) {
        durationSec = parseRussianDurationText(arr[14].duration);
      }

      let playlistId = null;
      if (arr.length > 20 && typeof arr[20] === 'string') {
        const plMatch = arr[20].match(/[?&]pl=([^&\s]+)/);
        if (plMatch) playlistId = plMatch[1];
      }

      items.push({ oid, id, title, durationSeconds: durationSec, playlistId });
    }
  } catch (err) {
    console.error('[VK Video] parseSearchPayload error:', err && err.message ? err.message : err);
  }
  return items;
}

function parsePlayerPayload(root) {
  try {
    const payload = root && Array.isArray(root.payload) ? root.payload : null;
    if (!payload || payload.length < 2 || !Array.isArray(payload[1]) || payload[1].length === 0) {
      return null;
    }
    const inner = payload[1];
    const opts = inner[inner.length - 1];
    const params = opts && opts.player && Array.isArray(opts.player.params) ? opts.player.params : null;
    if (!params || params.length === 0) return null;

    const param = params[0] || {};
    const hlsUrl = typeof param.hls === 'string' && param.hls ? param.hls : null;
    const directUrls = {};
    const qualities = ['2160', '1440', '1080', '720', '480', '360', '240'];
    for (let i = 0; i < qualities.length; i++) {
      const q = qualities[i];
      if (typeof param[`url${q}`] === 'string' && param[`url${q}`]) {
        directUrls[q] = param[`url${q}`];
      }
    }

    let bestQuality = 'SD';
    if (directUrls['2160']) bestQuality = '4K';
    else if (directUrls['1440']) bestQuality = '2K';
    else if (directUrls['1080']) bestQuality = '1080p';
    else if (directUrls['720']) bestQuality = '720p';
    else if (directUrls['480']) bestQuality = '480p';
    else if (hlsUrl) bestQuality = 'Auto (HLS)';

    const relatedVideos = [];
    const nextOther = opts.mvData && Array.isArray(opts.mvData.next_other_videos) ? opts.mvData.next_other_videos : [];
    for (let i = 0; i < nextOther.length; i++) {
      const obj = nextOther[i];
      if (!obj || typeof obj.vid !== 'string') continue;
      const parts = obj.vid.split('_');
      if (parts.length !== 2) continue;
      const relTitle = cleanHtmlEntities(obj.title || '');
      if (!relTitle) continue;
      relatedVideos.push({
        oid: parts[0],
        id: parts[1],
        title: relTitle,
        durationSeconds: parseDurationString(obj.duration || ''),
        playlistId: null
      });
    }

    return { hlsUrl, directUrls, bestQuality, relatedVideos };
  } catch (err) {
    console.error('[VK Video] parsePlayerPayload error:', err && err.message ? err.message : err);
    return null;
  }
}

async function searchVideos(query) {
  const root = await postVk({ al: '1', act: 'search_video', q: query });
  return root ? parseSearchPayload(root) : [];
}

async function resolveStream(oid, id) {
  const root = await postVk({ al: '1', act: 'show', video: `${oid}_${id}` });
  return root ? parsePlayerPayload(root) : null;
}

function detectVkQuality(bestQuality, lowerTitle) {
  if (bestQuality && bestQuality !== 'Auto (HLS)') return bestQuality;
  if (lowerTitle.includes('2160') || lowerTitle.includes('4k')) return '4K';
  if (lowerTitle.includes('1440') || lowerTitle.includes('2k')) return '2K';
  if (lowerTitle.includes('1080') || lowerTitle.includes('fhd')) return '1080p';
  if (lowerTitle.includes('720') || lowerTitle.includes('hd')) return '720p';
  if (lowerTitle.includes('480') || lowerTitle.includes('sd')) return '480p';
  return '1080p';
}

function pickStreamUrl(streamInfo) {
  if (!streamInfo) return null;
  return (
    streamInfo.hlsUrl ||
    streamInfo.directUrls['1080'] ||
    streamInfo.directUrls['720'] ||
    streamInfo.directUrls['480'] ||
    null
  );
}

function toNuvioStream(item, streamUrl, quality, voiceover, score) {
  return buildStreamResult({
    rawTitle: item.title,
    voiceover,
    url: streamUrl,
    quality,
    durationSeconds: item.durationSeconds,
    headers: VK_PLAY_HEADERS,
    score
  });
}

async function resolveCandidates(candidates, mapFn) {
  const out = [];
  for (let i = 0; i < candidates.length; i++) {
    const item = candidates[i];
    const info = await resolveStream(item.oid, item.id);
    const streamUrl = pickStreamUrl(info);
    if (!streamUrl) continue;
    out.push(mapFn(item, info, streamUrl));
  }
  return out;
}

async function findMovieStreams(ctx, maxHeight, strictYear) {
  const targetSec = ctx.runtimeMinutes * 60;
  const titleYears = getTitleYearTokens(ctx.title, ctx.originalTitle);
  const queries = buildMovieQueries(ctx.title, ctx.year, ctx.originalTitle, strictYear);
  const results = [];
  const seenUrls = new Set();
  const seenKeys = new Set();

  for (let qi = 0; qi < queries.length; qi++) {
    const raw = await searchVideos(queries[qi]);
    const candidates = [];
    for (let i = 0; i < raw.length; i++) {
      const item = raw[i];
      const key = `${item.oid}_${item.id}`;
      if (seenKeys.has(key)) continue;
      const lower = item.title.toLowerCase();
      if (hasStopWordsOrCam(lower)) continue;
      if (!isTitleRelevant(item.title, ctx.title, ctx.originalTitle)) continue;
      if (!isMovieYearMatch(item.title, ctx.year, strictYear, titleYears)) continue;
      if (!isValidDuration(item.durationSeconds, targetSec, false, true)) continue;
      seenKeys.add(key);
      candidates.push(item);
      if (candidates.length >= MAX_SOURCES - results.length + 2) break;
    }

    const resolved = await resolveCandidates(candidates, (item, info, streamUrl) => {
      const lower = item.title.toLowerCase();
      const quality = detectVkQuality(info.bestQuality, lower);
      const voiceover = detectVoiceover(lower);
      const score = calculateMovieScore(lower, ctx.year, quality, voiceover, maxHeight, 'vk');
      return toNuvioStream(item, streamUrl, quality, voiceover, score);
    });

    appendUniqueStreams(results, seenUrls, resolved, MAX_SOURCES);
    if (shouldStopEarly(results)) break;
  }

  return results;
}

async function findAlbumEpisodes(ctx, seasonNum, episodeNum, targetSec, maxHeight, initialRaw) {
  const pool = initialRaw.slice();
  pool.push(...(await searchVideos(`${ctx.title} ${seasonNum} сезон`)));

  const relevant = [];
  const seenKeys = new Set();
  for (let i = 0; i < pool.length; i++) {
    const item = pool[i];
    const key = `${item.oid}_${item.id}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    if (isTitleRelevant(item.title, ctx.title, ctx.originalTitle)) {
      relevant.push(item);
    }
  }

  const direct = relevant
    .filter((item) => {
      const lower = item.title.toLowerCase();
      return (
        !hasStopWordsOrCam(lower) &&
        isEpisodeMatch(lower, seasonNum, episodeNum) &&
        isValidDuration(item.durationSeconds, targetSec, true, true)
      );
    })
    .slice(0, 4);

  if (direct.length > 0) {
    return resolveCandidates(direct, (item, info, streamUrl) => {
      const lower = item.title.toLowerCase();
      const quality = detectVkQuality(info.bestQuality, lower);
      const voiceover = detectVoiceover(lower);
      const score = calculateEpisodeScore(lower, seasonNum, episodeNum, quality, voiceover, maxHeight, 'vk');
      return toNuvioStream(item, streamUrl, quality, voiceover, score);
    });
  }

  const seeds = relevant
    .slice()
    .sort((a, b) => (b.playlistId ? 1 : 0) - (a.playlistId ? 1 : 0))
    .slice(0, 3);

  const relatedPool = [];
  const seenRelated = new Set();
  for (let i = 0; i < seeds.length; i++) {
    const info = await resolveStream(seeds[i].oid, seeds[i].id);
    const rel = info && Array.isArray(info.relatedVideos) ? info.relatedVideos : [];
    for (let j = 0; j < rel.length; j++) {
      const item = rel[j];
      const key = `${item.oid}_${item.id}`;
      if (seenRelated.has(key)) continue;
      seenRelated.add(key);
      const lower = item.title.toLowerCase();
      if (
        !hasStopWordsOrCam(lower) &&
        isTitleRelevant(item.title, ctx.title, ctx.originalTitle) &&
        isEpisodeMatch(lower, seasonNum, episodeNum) &&
        isValidDuration(item.durationSeconds, targetSec, true, true)
      ) {
        relatedPool.push(item);
        if (relatedPool.length >= 4) break;
      }
    }
    if (relatedPool.length >= 4) break;
  }

  return resolveCandidates(relatedPool, (item, info, streamUrl) => {
    const lower = item.title.toLowerCase();
    const quality = detectVkQuality(info.bestQuality, lower);
    const voiceover = detectVoiceover(lower);
    const score = calculateEpisodeScore(lower, seasonNum, episodeNum, quality, voiceover, maxHeight, 'vk');
    return toNuvioStream(item, streamUrl, quality, voiceover, score);
  });
}

async function findEpisodeStreams(ctx, seasonNum, episodeNum, maxHeight) {
  const targetSec = ctx.runtimeMinutes * 60;
  const queries = buildEpisodeQueries(ctx.title, seasonNum, episodeNum, ctx.originalTitle);
  const results = [];
  const seenUrls = new Set();
  const seenKeys = new Set();
  const rawPool = [];

  for (let qi = 0; qi < queries.length; qi++) {
    const raw = await searchVideos(queries[qi]);
    rawPool.push(...raw);
    const candidates = [];
    for (let i = 0; i < raw.length; i++) {
      const item = raw[i];
      const key = `${item.oid}_${item.id}`;
      if (seenKeys.has(key)) continue;
      const lower = item.title.toLowerCase();
      if (hasStopWordsOrCam(lower)) continue;
      if (!isTitleRelevant(item.title, ctx.title, ctx.originalTitle)) continue;
      if (!isEpisodeMatch(lower, seasonNum, episodeNum)) continue;
      if (!isValidDuration(item.durationSeconds, targetSec, true, true)) continue;
      seenKeys.add(key);
      candidates.push(item);
      if (candidates.length >= MAX_SOURCES - results.length + 2) break;
    }

    const resolved = await resolveCandidates(candidates, (item, info, streamUrl) => {
      const lower = item.title.toLowerCase();
      const quality = detectVkQuality(info.bestQuality, lower);
      const voiceover = detectVoiceover(lower);
      const score = calculateEpisodeScore(lower, seasonNum, episodeNum, quality, voiceover, maxHeight, 'vk');
      return toNuvioStream(item, streamUrl, quality, voiceover, score);
    });

    appendUniqueStreams(results, seenUrls, resolved, MAX_SOURCES);
    if (shouldStopEarly(results)) break;
  }

  if (results.length === 0) {
    const fallback = await findAlbumEpisodes(ctx, seasonNum, episodeNum, targetSec, maxHeight, rawPool);
    appendUniqueStreams(results, seenUrls, fallback, MAX_SOURCES);
  }

  return results;
}

async function getStreams(tmdbId, mediaType, season, episode) {
  try {
    const settings = getSettings();
    const maxHeight = getMaxSupportedHeight(settings);
    const strictYear = settings.strictYear !== false;
    const ctx = await fetchTmdbContext(tmdbId, mediaType, season, episode, settings);
    if (!ctx.title) return [];

    const streams =
      ctx.mediaType === 'tv' && season != null && episode != null
        ? await findEpisodeStreams(ctx, Number(season), Number(episode), maxHeight)
        : await findMovieStreams(ctx, maxHeight, strictYear);

    streams.sort((a, b) => b._score - a._score);
    return streams.map(({ _score, ...clean }) => clean);
  } catch (err) {
    console.error('[VK Video] getStreams error:', err && err.message ? err.message : err);
    return [];
  }
}

module.exports = { getStreams, onSettings };
