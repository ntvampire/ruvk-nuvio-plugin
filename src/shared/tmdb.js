import { readResponseText } from './encoding.js';

export const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export function resolveTmdbApiKey(settings = {}) {
  const customKey = settings && typeof settings.tmdbApiKey === 'string' ? settings.tmdbApiKey.trim() : '';
  if (customKey) return customKey;
  if (typeof globalThis !== 'undefined' && typeof globalThis.TMDB_API_KEY === 'string') {
    return globalThis.TMDB_API_KEY.trim();
  }
  return '';
}

export function normalizeMediaType(mediaType) {
  const lower = String(mediaType || '').toLowerCase();
  return lower === 'tv' || lower === 'series' || lower === 'show' ? 'tv' : 'movie';
}

function parseYear(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return 0;
  const match = dateStr.match(/^(\d{4})/);
  return match ? parseInt(match[1], 10) : 0;
}

function cleanExternalId(rawId) {
  return String(rawId || '')
    .trim()
    .replace(/^(tmdb|movie|series|tv):/i, '')
    .replace(/^tmdb\//i, '')
    .split(':')[0]
    .split('/')[0]
    .trim();
}

async function resolveImdbToTmdbId(imdbId, normalizedType, apiKey) {
  const findUrl = `https://api.themoviedb.org/3/find/${encodeURIComponent(
    imdbId
  )}?api_key=${encodeURIComponent(apiKey)}&external_source=imdb_id&language=ru-RU`;
  const resp = await fetch(findUrl, {
    headers: { 'User-Agent': DEFAULT_USER_AGENT }
  });
  if (!resp.ok) {
    throw new Error(`TMDB find HTTP ${resp.status} for ${imdbId}`);
  }
  const data = JSON.parse(await readResponseText(resp, 'utf-8'));
  const list = normalizedType === 'tv' ? data.tv_results : data.movie_results;
  const fallbackList = normalizedType === 'tv' ? data.movie_results : data.tv_results;
  const hit =
    (Array.isArray(list) && list[0]) ||
    (Array.isArray(fallbackList) && fallbackList[0]) ||
    null;
  if (!hit || !hit.id) {
    throw new Error(`TMDB find returned no match for ${imdbId}`);
  }
  return String(hit.id);
}

export async function fetchTmdbContext(rawId, mediaType, season, episode, settings = {}) {
  const apiKey = resolveTmdbApiKey(settings);
  if (!apiKey) {
    throw new Error('TMDB_API_KEY is not configured in Nuvio or plugin settings');
  }

  const normalizedType = normalizeMediaType(mediaType);
  let tmdbId = cleanExternalId(rawId);
  if (/^tt\d+$/i.test(tmdbId)) {
    tmdbId = await resolveImdbToTmdbId(tmdbId, normalizedType, apiKey);
  }
  if (!/^\d+$/.test(tmdbId)) {
    throw new Error(`Unsupported media ID for TMDB lookup: ${rawId}`);
  }

  const detailsUrl = `https://api.themoviedb.org/3/${normalizedType}/${encodeURIComponent(
    tmdbId
  )}?api_key=${encodeURIComponent(apiKey)}&language=ru-RU`;

  const response = await fetch(detailsUrl, {
    headers: { 'User-Agent': DEFAULT_USER_AGENT }
  });
  if (!response.ok) {
    throw new Error(`TMDB HTTP ${response.status}`);
  }

  const detailsText = await readResponseText(response, 'utf-8');
  const dto = JSON.parse(detailsText);

  if (normalizedType === 'movie') {
    return {
      mediaType: 'movie',
      title: dto.title || dto.original_title || '',
      originalTitle: dto.original_title || '',
      year: parseYear(dto.release_date),
      runtimeMinutes: Number(dto.runtime) || 0
    };
  }

  let episodeRuntime =
    Array.isArray(dto.episode_run_time) && dto.episode_run_time.length > 0
      ? Number(dto.episode_run_time[0]) || 0
      : 0;

  if (season != null && episode != null) {
    try {
      const seasonUrl = `https://api.themoviedb.org/3/tv/${encodeURIComponent(
        tmdbId
      )}/season/${Number(season)}?api_key=${encodeURIComponent(apiKey)}&language=ru-RU`;
      const sResp = await fetch(seasonUrl, {
        headers: { 'User-Agent': DEFAULT_USER_AGENT }
      });
      if (sResp.ok) {
        const sData = JSON.parse(await readResponseText(sResp, 'utf-8'));
        const epObj = Array.isArray(sData.episodes)
          ? sData.episodes.find((ep) => Number(ep.episode_number) === Number(episode))
          : null;
        if (epObj && Number(epObj.runtime) > 0) {
          episodeRuntime = Number(epObj.runtime);
        }
      }
    } catch (_) {
      // Фолбэк на среднюю длительность серии из карточки сериала
    }
  }

  return {
    mediaType: 'tv',
    title: dto.name || dto.original_name || '',
    originalTitle: dto.original_name || '',
    year: parseYear(dto.first_air_date),
    runtimeMinutes: episodeRuntime
  };
}
