import { readResponseText } from '../shared/encoding.js';
import {
  appendUniqueStreams,
  buildEpisodeQueries,
  buildMovieQueries,
  calculateEpisodeScore,
  calculateMovieScore,
  detectVoiceover,
  formatStreamTitle,
  getMaxSupportedHeight,
  hasConflictingSeason,
  hasExplicitSeason,
  hasStopWordsOrCam,
  isEpisodeMatch,
  isPlaylistEpisodeMatch,
  isTitleRelevant,
  isValidDuration,
  shouldStopEarly
} from '../shared/matcher.js';
import { getSettings, onSettings } from '../shared/settings.js';
import { DEFAULT_USER_AGENT, fetchTmdbContext } from '../shared/tmdb.js';

const RUTUBE_HEADERS = {
  'User-Agent': DEFAULT_USER_AGENT,
  Referer: 'https://rutube.ru/'
};

const MAX_SOURCES = 6;

async function fetchRutubeJson(url) {
  try {
    const resp = await fetch(url, { headers: RUTUBE_HEADERS });
    if (!resp.ok) return null;
    const text = await readResponseText(resp, 'utf-8');
    return JSON.parse(text);
  } catch (err) {
    console.error('[Rutube] Request failed:', url, err && err.message ? err.message : err);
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

async function getStreamUrl(videoId) {
  const url = `https://rutube.ru/api/play/options/${encodeURIComponent(videoId)}/?format=json`;
  const data = await fetchRutubeJson(url);
  if (!data || data.is_deleted || data.is_payed) return null;
  const balancer = data.video_balancer || {};
  return balancer.default || balancer.m3u8 || null;
}

function detectRutubeQuality(streamUrl, lowerTitle) {
  const lowerUrl = String(streamUrl || '').toLowerCase();
  if (lowerUrl.includes('3840x2160') || lowerUrl.includes('2160') || lowerTitle.includes('4k') || lowerTitle.includes('2160')) {
    return '4K';
  }
  if (lowerUrl.includes('2560x1440') || lowerUrl.includes('1440') || lowerTitle.includes('2k') || lowerTitle.includes('1440')) {
    return '2K';
  }
  if (lowerUrl.includes('1920x1080') || lowerUrl.includes('1080') || lowerTitle.includes('1080') || lowerTitle.includes('fhd')) {
    return '1080p';
  }
  if (lowerUrl.includes('1280x720') || lowerUrl.includes('720') || lowerTitle.includes('720') || lowerTitle.includes('hd')) {
    return '720p';
  }
  if (lowerUrl.includes('848x480') || lowerUrl.includes('640x480') || lowerUrl.includes('480') || lowerTitle.includes('480') || lowerTitle.includes('sd')) {
    return '480p';
  }
  return '1080p';
}

function toNuvioStream(item, streamUrl, quality, voiceover, score) {
  return {
    name: 'Rutube',
    title: formatStreamTitle(item.title, voiceover),
    url: streamUrl,
    quality,
    language: 'ru',
    headers: RUTUBE_HEADERS,
    _score: score
  };
}

async function resolveCandidates(candidates, resolverFn) {
  const out = [];
  for (let i = 0; i < candidates.length; i++) {
    const item = candidates[i];
    const streamUrl = await getStreamUrl(item.id);
    if (!streamUrl) continue;
    out.push(resolverFn(item, streamUrl));
  }
  return out;
}

async function findMovieStreams(ctx, maxHeight) {
  const targetSec = ctx.runtimeMinutes * 60;
  const queries = buildMovieQueries(ctx.title, ctx.year, ctx.originalTitle);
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
      if (!isValidDuration(Number(item.duration) || 0, targetSec, false, false)) continue;
      seenIds.add(item.id);
      candidates.push(item);
      if (candidates.length >= MAX_SOURCES - results.length + 2) break;
    }

    const resolved = await resolveCandidates(candidates, (item, streamUrl) => {
      const lower = String(item.title || '').toLowerCase();
      const quality = detectRutubeQuality(streamUrl, lower);
      const voiceover = detectVoiceover(lower);
      const score = calculateMovieScore(lower, ctx.year, quality, voiceover, maxHeight, 'rutube');
      return toNuvioStream(item, streamUrl, quality, voiceover, score);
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

  return resolveCandidates(matched, (item, streamUrl) => {
    const lower = String(item.title || '').toLowerCase();
    const quality = detectRutubeQuality(streamUrl, lower);
    const voiceover = detectVoiceover(lower);
    const score = calculateEpisodeScore(lower, seasonNum, episodeNum, quality, voiceover, maxHeight, 'rutube');
    return toNuvioStream(item, streamUrl, quality, voiceover, score);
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

    const resolved = await resolveCandidates(candidates, (item, streamUrl) => {
      const lower = String(item.title || '').toLowerCase();
      const quality = detectRutubeQuality(streamUrl, lower);
      const voiceover = detectVoiceover(lower);
      const score = calculateEpisodeScore(lower, seasonNum, episodeNum, quality, voiceover, maxHeight, 'rutube');
      return toNuvioStream(item, streamUrl, quality, voiceover, score);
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
    const ctx = await fetchTmdbContext(tmdbId, mediaType, season, episode, settings);
    if (!ctx.title) return [];

    const streams =
      ctx.mediaType === 'tv' && season != null && episode != null
        ? await findEpisodeStreams(ctx, Number(season), Number(episode), maxHeight)
        : await findMovieStreams(ctx, maxHeight);

    streams.sort((a, b) => b._score - a._score);
    return streams.map(({ _score, ...clean }) => clean);
  } catch (err) {
    console.error('[Rutube] getStreams error:', err && err.message ? err.message : err);
    return [];
  }
}

module.exports = { getStreams, onSettings };
