import { readResponseText } from '../shared/encoding.js';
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
  hasConflictingSeason,
  hasExplicitSeason,
  hasStopWordsOrCam,
  isEpisodeMatch,
  isMovieYearMatch,
  isPlaylistEpisodeMatch,
  isTitleRelevant,
  isValidDuration,
  shouldStopEarly
} from '../shared/matcher.js';
import { getSettings, onSettings } from '../shared/settings.js';
import { DEFAULT_USER_AGENT, fetchTmdbContext } from '../shared/tmdb.js';

const RUTUBE_API_HEADERS = {
  'User-Agent': DEFAULT_USER_AGENT,
  Referer: 'https://rutube.ru/'
};

const RUTUBE_PLAY_HEADERS = {
  Referer: 'https://rutube.ru/'
};

const MAX_SOURCES = 5;

async function fetchRutubeText(url) {
  try {
    const resp = await fetch(url, { headers: RUTUBE_API_HEADERS });
    if (!resp.ok) return null;
    return await readResponseText(resp, 'utf-8');
  } catch (err) {
    console.error('[Rutube] Request failed:', url, err && err.message ? err.message : err);
    return null;
  }
}

async function fetchRutubeJson(url) {
  const text = await fetchRutubeText(url);
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (err) {
    console.error('[Rutube] JSON parse failed:', url, err && err.message ? err.message : err);
    return null;
  }
}

async function searchVideos(query) {
  const url = `https://rutube.ru/api/search/video/?query=${encodeURIComponent(query)}&format=json`;
  const data = await fetchRutubeJson(url);
  return data && Array.isArray(data.results) ? data.results : [];
}

async function getUserPlaylists(authorId) {
  if (!authorId || authorId <= 0) return [];
  const url = `https://rutube.ru/api/playlist/user/${authorId}/?format=json&limit=50`;
  const data = await fetchRutubeJson(url);
  return data && Array.isArray(data.results) ? data.results : [];
}

async function getPlaylistVideos(playlistId) {
  if (!playlistId || playlistId <= 0) return [];
  const url = `https://rutube.ru/api/playlist/custom/${playlistId}/videos/?format=json&limit=100`;
  const data = await fetchRutubeJson(url);
  return data && Array.isArray(data.results) ? data.results : [];
}

function heightToQualityLabel(height) {
  if (height >= 2000) return '4K';
  if (height >= 1400) return '2K';
  if (height >= 1000) return '1080p';
  if (height >= 700) return '720p';
  if (height >= 450) return '480p';
  if (height > 0) return '360p';
  return null;
}

function parseMasterVariants(m3u8Text) {
  const lines = String(m3u8Text || '').split(/\r?\n/);
  const variants = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.startsWith('#EXT-X-STREAM-INF:')) continue;
    const resMatch = line.match(/RESOLUTION=(\d+)x(\d+)/i);
    const bwMatch = line.match(/BANDWIDTH=(\d+)/i);
    const width = resMatch ? parseInt(resMatch[1], 10) : 0;
    const height = resMatch ? parseInt(resMatch[2], 10) : 0;
    const bandwidth = bwMatch ? parseInt(bwMatch[1], 10) : 0;
    let url = '';
    for (let j = i + 1; j < lines.length; j++) {
      const next = lines[j].trim();
      if (!next) continue;
      if (!next.startsWith('#')) {
        url = next;
        i = j;
      }
      break;
    }
    if (url.startsWith('http')) {
      // Нормализуем вертикальную высоту для широкоформатного кино (1920x800 -> 1080p, 1280x536 -> 720p)
      const effectiveHeight =
        width >= 3800 ? 2160 :
        width >= 2500 ? 1440 :
        width >= 1900 ? 1080 :
        width >= 1200 ? 720 :
        width >= 800 ? 480 : height;
      variants.push({
        url,
        height: effectiveHeight,
        bandwidth,
        isRtbcdn: url.includes('rtbcdn.ru')
      });
    }
  }
  return variants;
}

async function resolveDirectHls(masterUrl, maxHeight) {
  const m3u8Text = await fetchRutubeText(masterUrl);
  if (!m3u8Text) return null;
  const variants = parseMasterVariants(m3u8Text);
  if (variants.length === 0) return null;

  const withinLimit = variants.filter((v) => v.height <= maxHeight);
  const pool = withinLimit.length > 0 ? withinLimit : variants;
  pool.sort((a, b) => {
    if (b.height !== a.height) return b.height - a.height;
    if (b.bandwidth !== a.bandwidth) return b.bandwidth - a.bandwidth;
    return (b.isRtbcdn ? 1 : 0) - (a.isRtbcdn ? 1 : 0);
  });

  const best = pool[0];
  return {
    url: best.url,
    quality: heightToQualityLabel(best.height)
  };
}

async function getResolvedStream(videoId, maxHeight) {
  const url = `https://rutube.ru/api/play/options/${encodeURIComponent(videoId)}/?format=json`;
  const data = await fetchRutubeJson(url);
  if (!data || data.is_deleted || data.is_payed) return null;
  const balancer = data.video_balancer || {};
  const masterUrl = balancer.default || balancer.m3u8 || null;
  if (!masterUrl) return null;

  const direct = await resolveDirectHls(masterUrl, maxHeight);
  if (direct) return direct;
  return { url: masterUrl, quality: null };
}

function detectRutubeQuality(streamUrl, lowerTitle) {
  const lowerUrl = String(streamUrl || '').toLowerCase();
  if (lowerUrl.includes('3840x') || lowerUrl.includes('2160') || lowerTitle.includes('4k') || lowerTitle.includes('2160')) {
    return '4K';
  }
  if (lowerUrl.includes('2560x') || lowerUrl.includes('1440') || lowerTitle.includes('2k') || lowerTitle.includes('1440')) {
    return '2K';
  }
  if (lowerUrl.includes('1920x') || lowerUrl.includes('1080') || lowerTitle.includes('1080') || lowerTitle.includes('fhd')) {
    return '1080p';
  }
  if (lowerUrl.includes('1280x') || lowerUrl.includes('720') || lowerTitle.includes('720') || lowerTitle.includes('hd')) {
    return '720p';
  }
  if (lowerUrl.includes('848x') || lowerUrl.includes('640x') || lowerUrl.includes('480') || lowerTitle.includes('480') || lowerTitle.includes('sd')) {
    return '480p';
  }
  return '1080p';
}

function toNuvioStream(item, resolved, quality, voiceover, score) {
  return buildStreamResult({
    rawTitle: item.title,
    voiceover,
    url: resolved.url,
    quality,
    durationSeconds: item.duration,
    headers: RUTUBE_PLAY_HEADERS,
    score
  });
}

async function resolveCandidates(candidates, maxHeight, resolverFn) {
  const out = [];
  for (let i = 0; i < candidates.length; i++) {
    const item = candidates[i];
    const resolved = await getResolvedStream(item.id, maxHeight);
    if (!resolved) continue;
    out.push(resolverFn(item, resolved));
  }
  return out;
}

async function findMovieStreams(ctx, maxHeight, strictYear) {
  const targetSec = ctx.runtimeMinutes * 60;
  const titleYears = getTitleYearTokens(ctx.title, ctx.originalTitle);
  const queries = buildMovieQueries(ctx.title, ctx.year, ctx.originalTitle, strictYear);
  const results = [];
  const seenUrls = new Set();
  const seenIds = new Set();

  for (let qi = 0; qi < queries.length; qi++) {
    const raw = await searchVideos(queries[qi]);
    const candidates = [];
    for (let i = 0; i < raw.length; i++) {
      const item = raw[i];
      if (!item || !item.id || seenIds.has(item.id)) continue;
      const lower = String(item.title || '').toLowerCase();
      if (hasStopWordsOrCam(lower)) continue;
      if (!isTitleRelevant(item.title, ctx.title, ctx.originalTitle)) continue;
      if (!isMovieYearMatch(item.title, ctx.year, strictYear, titleYears, item.description || '')) continue;
      if (!isValidDuration(Number(item.duration) || 0, targetSec, false, false)) continue;
      seenIds.add(item.id);
      candidates.push(item);
      if (candidates.length >= MAX_SOURCES - results.length + 2) break;
    }

    const resolved = await resolveCandidates(candidates, maxHeight, (item, streamData) => {
      const lower = String(item.title || '').toLowerCase();
      const quality = streamData.quality || detectRutubeQuality(streamData.url, lower);
      const voiceover = detectVoiceover(lower);
      const score = calculateMovieScore(lower, ctx.year, quality, voiceover, maxHeight, 'rutube');
      return toNuvioStream(item, streamData, quality, voiceover, score);
    });

    appendUniqueStreams(results, seenUrls, resolved, MAX_SOURCES);
    if (shouldStopEarly(results)) break;
  }

  return results;
}

async function findPlaylistEpisodes(ctx, seasonNum, episodeNum, targetSec, maxHeight, initialRaw) {
  const pool = initialRaw.slice();
  const hasAuthor = (arr) =>
    arr.some((it) => isTitleRelevant(it.title, ctx.title, ctx.originalTitle) && it.author && it.author.id > 0);

  if (!hasAuthor(pool)) {
    pool.push(...(await searchVideos(`${ctx.title} ${seasonNum} сезон`)));
  }

  const authorIds = [];
  const seenAuthors = new Set();
  for (let i = 0; i < pool.length; i++) {
    const it = pool[i];
    const aid = it && it.author ? Number(it.author.id) : 0;
    if (aid > 0 && !seenAuthors.has(aid) && isTitleRelevant(it.title, ctx.title, ctx.originalTitle)) {
      seenAuthors.add(aid);
      authorIds.push(aid);
      if (authorIds.length >= 3) break;
    }
  }
  if (authorIds.length === 0) return [];

  const playlists = [];
  const seenPlaylists = new Set();
  for (let i = 0; i < authorIds.length; i++) {
    const userPls = await getUserPlaylists(authorIds[i]);
    for (let j = 0; j < userPls.length; j++) {
      const pl = userPls[j];
      if (!pl || !pl.id || seenPlaylists.has(pl.id)) continue;
      const plLower = String(pl.title || '').toLowerCase();
      const count = Number(pl.videos_count) || 0;
      if (
        (count === 0 || count >= episodeNum) &&
        isTitleRelevant(pl.title, ctx.title, ctx.originalTitle) &&
        !hasConflictingSeason(plLower, seasonNum)
      ) {
        seenPlaylists.add(pl.id);
        playlists.push(pl);
        if (playlists.length >= 3) break;
      }
    }
    if (playlists.length >= 3) break;
  }

  const matched = [];
  const seenIds = new Set();
  for (let i = 0; i < playlists.length; i++) {
    const pl = playlists[i];
    const plHasSeason = hasExplicitSeason(String(pl.title || '').toLowerCase(), seasonNum);
    const videos = await getPlaylistVideos(pl.id);
    for (let j = 0; j < videos.length; j++) {
      const item = videos[j];
      if (!item || !item.id || seenIds.has(item.id)) continue;
      const lower = String(item.title || '').toLowerCase();
      if (hasStopWordsOrCam(lower)) continue;
      if (!isPlaylistEpisodeMatch(lower, seasonNum, episodeNum, plHasSeason)) continue;
      if (!isValidDuration(Number(item.duration) || 0, targetSec, true, false)) continue;
      seenIds.add(item.id);
      matched.push(item);
      if (matched.length >= 4) break;
    }
    if (matched.length >= 4) break;
  }

  return resolveCandidates(matched, maxHeight, (item, streamData) => {
    const lower = String(item.title || '').toLowerCase();
    const quality = streamData.quality || detectRutubeQuality(streamData.url, lower);
    const voiceover = detectVoiceover(lower);
    const score = calculateEpisodeScore(lower, seasonNum, episodeNum, quality, voiceover, maxHeight, 'rutube');
    return toNuvioStream(item, streamData, quality, voiceover, score);
  });
}

async function findEpisodeStreams(ctx, seasonNum, episodeNum, maxHeight) {
  const targetSec = ctx.runtimeMinutes * 60;
  const queries = buildEpisodeQueries(ctx.title, seasonNum, episodeNum, ctx.originalTitle);
  const results = [];
  const seenUrls = new Set();
  const seenIds = new Set();
  const rawPool = [];

  for (let qi = 0; qi < queries.length; qi++) {
    const raw = await searchVideos(queries[qi]);
    rawPool.push(...raw);
    const candidates = [];
    for (let i = 0; i < raw.length; i++) {
      const item = raw[i];
      if (!item || !item.id || seenIds.has(item.id)) continue;
      const lower = String(item.title || '').toLowerCase();
      if (hasStopWordsOrCam(lower)) continue;
      if (!isTitleRelevant(item.title, ctx.title, ctx.originalTitle)) continue;
      if (!isEpisodeMatch(lower, seasonNum, episodeNum)) continue;
      if (!isValidDuration(Number(item.duration) || 0, targetSec, true, false)) continue;
      seenIds.add(item.id);
      candidates.push(item);
      if (candidates.length >= MAX_SOURCES - results.length + 2) break;
    }

    const resolved = await resolveCandidates(candidates, maxHeight, (item, streamData) => {
      const lower = String(item.title || '').toLowerCase();
      const quality = streamData.quality || detectRutubeQuality(streamData.url, lower);
      const voiceover = detectVoiceover(lower);
      const score = calculateEpisodeScore(lower, seasonNum, episodeNum, quality, voiceover, maxHeight, 'rutube');
      return toNuvioStream(item, streamData, quality, voiceover, score);
    });

    appendUniqueStreams(results, seenUrls, resolved, MAX_SOURCES);
    if (shouldStopEarly(results)) break;
  }

  if (results.length === 0) {
    const fallback = await findPlaylistEpisodes(ctx, seasonNum, episodeNum, targetSec, maxHeight, rawPool);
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
    console.error('[Rutube] getStreams error:', err && err.message ? err.message : err);
    return [];
  }
}

module.exports = { getStreams, onSettings };
