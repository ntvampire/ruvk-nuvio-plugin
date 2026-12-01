import { readResponseText } from '../shared/encoding.js';
import {
  CAM_REGEX,
  getTitleYearTokens,
  isEpisodeMatch,
  isMovieYearMatch,
  isTitleRelevant,
  qualityToHeight
} from '../shared/matcher.js';
import { getSettings } from '../shared/settings.js';
import { DEFAULT_USER_AGENT, fetchTmdbContext } from '../shared/tmdb.js';

const JACRED_PRESETS = [
  { label: 'Авто (перебор известных серверов)', value: 'auto' },
  { label: 'jr.maxvol.pro (основной)', value: 'https://jr.maxvol.pro' },
  { label: 'jacred.ru', value: 'https://jacred.ru' },
  { label: 'jacred.viewbox.dev', value: 'https://jacred.viewbox.dev' },
  { label: 'jacred.xyz', value: 'https://jacred.xyz' },
  { label: 'jac.red', value: 'https://jac.red' },
  { label: 'Свой URL (из поля ниже)', value: 'custom' }
];

const DEFAULT_SERVERS = [
  'https://jr.maxvol.pro',
  'https://jacred.ru',
  'https://jacred.viewbox.dev',
  'https://jacred.xyz',
  'https://jac.red'
];

// Российские, русскоязычные и белорусские трекеры (исключая toloka/mazepa/hurtom и т.п.)
const RU_BY_TRACKERS = new Set([
  'rutracker',
  'rutor',
  'kinozal',
  'nnmclub',
  'megapeer',
  'bitru',
  'selezen',
  'korsars',
  'torrentby',
  'torrentsby',
  'baibako',
  'lostfilm',
  'anidub',
  'animelayer',
  'rustorka',
  'tfile',
  'riperam',
  'tapochek',
  'trurutor',
  'bluebird',
  'hdreactor'
]);

const MAX_RESULTS = 20;

function normalizeBaseUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) {
    s = `https://${s}`;
  }
  return s.replace(/\/+$/, '');
}

function resolveCandidateServers(settings) {
  const customUrl = normalizeBaseUrl(settings.customServerUrl);
  const preset = String(settings.serverPreset || 'auto').trim();

  if (preset === 'custom') {
    return customUrl ? [customUrl] : DEFAULT_SERVERS.slice();
  }
  if (preset !== 'auto') {
    const selected = normalizeBaseUrl(preset);
    const ordered = [];
    if (customUrl) ordered.push(customUrl);
    if (selected && !ordered.includes(selected)) ordered.push(selected);
    for (let i = 0; i < DEFAULT_SERVERS.length; i++) {
      if (!ordered.includes(DEFAULT_SERVERS[i])) ordered.push(DEFAULT_SERVERS[i]);
    }
    return ordered;
  }

  // В режиме auto: сначала пользовательский URL (если указан), затем публичные зеркала по очереди
  const list = [];
  if (customUrl) list.push(customUrl);
  for (let i = 0; i < DEFAULT_SERVERS.length; i++) {
    if (!list.includes(DEFAULT_SERVERS[i])) list.push(DEFAULT_SERVERS[i]);
  }
  return list;
}

function base32ToHex(base32) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = String(base32 || '').toUpperCase().replace(/=+$/, '');
  let bits = 0;
  let value = 0;
  let hex = '';
  for (let i = 0; i < clean.length; i++) {
    const idx = alphabet.indexOf(clean[i]);
    if (idx < 0) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      hex += ((value >> bits) & 0xff).toString(16).padStart(2, '0');
    }
  }
  return hex.length === 40 ? hex : null;
}

function extractInfoHash(magnet) {
  const m = String(magnet || '').match(/btih:([a-fA-F0-9]{40}|[A-Za-z2-7]{32})/i);
  if (!m) return null;
  const raw = m[1];
  if (/^[a-fA-F0-9]{40}$/.test(raw)) return raw.toLowerCase();
  return base32ToHex(raw);
}

const FALLBACK_RETRACKERS = [
  'http://retracker.local/announce',
  'udp://tracker.opentrackr.org:1337/announce'
];
const MAX_MAGNET_TRACKERS = 25;

function extractMagnetTrackers(magnet) {
  const raw = String(magnet || '');
  const qIdx = raw.indexOf('?');
  if (qIdx < 0) return [];
  const params = raw.slice(qIdx + 1).split('&');
  const trackers = [];
  for (let i = 0; i < params.length; i++) {
    const part = params[i];
    if (!part || !/^tr=/i.test(part)) continue;
    const val = part.slice(3);
    let decoded = val;
    try {
      decoded = decodeURIComponent(val);
    } catch (_) {
      decoded = val;
    }
    decoded = decoded.trim();
    if (/^(?:https?|udp):\/\//i.test(decoded)) {
      trackers.push(decoded);
    }
  }
  return trackers;
}

function buildMergedMagnet(baseMagnet, infoHash, trackerSet) {
  const raw = String(baseMagnet || '');
  const qIdx = raw.indexOf('?');
  const keptParams = [];
  let hasXt = false;

  if (qIdx >= 0) {
    const params = raw.slice(qIdx + 1).split('&');
    for (let i = 0; i < params.length; i++) {
      const part = params[i];
      if (!part || /^tr=/i.test(part)) continue;
      if (/^xt=/i.test(part)) hasXt = true;
      keptParams.push(part);
    }
  }
  if (!hasXt && infoHash) {
    keptParams.unshift(`xt=urn:btih:${infoHash}`);
  }

  const trackers = Array.from(trackerSet || []);
  const finalTrackers = trackers.length > 0 ? trackers : FALLBACK_RETRACKERS;
  const limit = Math.min(finalTrackers.length, MAX_MAGNET_TRACKERS);
  for (let i = 0; i < limit; i++) {
    keptParams.push(`tr=${encodeURIComponent(finalTrackers[i])}`);
  }

  return `magnet:?${keptParams.join('&')}`;
}

function formatMergedTrackerLabel(trackerNames) {
  if (!Array.isArray(trackerNames) || trackerNames.length === 0) return '';
  if (trackerNames.length <= 3) return trackerNames.join(', ');
  return `${trackerNames.slice(0, 2).join(', ')} +${trackerNames.length - 2}`;
}

function formatQualityLabel(rawQuality, title = '') {
  const q = Number(rawQuality) || 0;
  if (q >= 2160) return '4K';
  if (q >= 1440) return '2K';
  if (q >= 1080) return '1080p';
  if (q >= 720) return '720p';

  const lower = String(title || '').toLowerCase();
  if (/\b(2160p?|4k|uhd)\b/i.test(lower)) return '4K';
  if (/\b(1440p?|2k)\b/i.test(lower)) return '2K';
  if (/\b1080[pi]?\b/i.test(lower)) return '1080p';
  if (/\b720[pi]?\b/i.test(lower)) return '720p';

  if (q >= 480) return '480p';
  if (q > 0) return `${q}p`;
  return 'SD';
}

function getMaxHeight(settings) {
  const pref = String(settings.maxQuality || '4k').toLowerCase();
  if (pref === '720') return 720;
  if (pref === '1080') return 1080;
  return 2160;
}

async function queryJacRedServer(baseUrl, query, typeParam, year) {
  let url = `${baseUrl}/api/v1.0/torrents?search=${encodeURIComponent(query)}`;
  if (typeParam) url += `&type=${encodeURIComponent(typeParam)}`;
  if (year > 0) url += `&year=${year}`;

  try {
    const resp = await fetch(url, {
      headers: {
        'User-Agent': DEFAULT_USER_AGENT,
        Accept: 'application/json'
      }
    });
    if (!resp.ok) return null;
    const text = await readResponseText(resp, 'utf-8');
    if (!text || text.trim()[0] !== '[') return null;
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : null;
  } catch (err) {
    console.error('[JacRed] Request failed:', baseUrl, err && err.message ? err.message : err);
    return null;
  }
}

async function fetchFromMirrors(servers, query, typeParam, year) {
  for (let i = 0; i < servers.length; i++) {
    const data = await queryJacRedServer(servers[i], query, typeParam, year);
    if (data !== null) {
      return { server: servers[i], items: data };
    }
  }
  return { server: null, items: [] };
}

function matchesYear(item, targetYear, isSeries, strictYear, titleYears, allowAdjacentYear = false) {
  if (!targetYear || targetYear <= 0) return true;
  const rel = Number(item.relased) || 0;
  // Для сериалов поздние сезоны часто помечаются годом выхода сезона, а не премьеры сериала
  if (isSeries) {
    return rel <= 0 ? true : rel >= targetYear - 1;
  }
  if (rel > 0) {
    return (strictYear && !allowAdjacentYear)
      ? rel === targetYear
      : Math.abs(rel - targetYear) <= 1;
  }
  // Если в JacRed год не распарсен (relased == 0), проверяем заголовок/оригинальное название раздачи
  const exact = isMovieYearMatch(
    item.title || '',
    targetYear,
    strictYear && !allowAdjacentYear,
    titleYears,
    item.originalname || ''
  );
  if (exact || !allowAdjacentYear) return exact;
  return (
    isMovieYearMatch(item.title || '', targetYear - 1, true, titleYears, item.originalname || '') ||
    isMovieYearMatch(item.title || '', targetYear + 1, true, titleYears, item.originalname || '')
  );
}

function matchesMediaKind(item, isSeries) {
  const types = Array.isArray(item.types)
    ? item.types.map((t) => String(t).toLowerCase())
    : [];
  const hasSeasons = Array.isArray(item.seasons) && item.seasons.length > 0;
  const lowerTitle = String(item.title || '').toLowerCase();

  if (isSeries) {
    if (types.length === 0) return true;
    return types.some((t) => t === 'serial' || t === 'tvshow' || t === 'docuserial' || t === 'anime');
  }

  // Для фильмов исключаем явные сериалы/ТВ-шоу и паки серий, но сохраняем мультфильмы (multfilm/cartoon) и документалки
  if (hasSeasons) return false;
  if (/\(\s*\d+\s*из\s*\d+\s*\)|\bсезон\b|\bсерии\b|\bs\d{1,2}e\d{1,2}\b/i.test(lowerTitle)) {
    return false;
  }
  if (types.length > 0 && types.every((t) => t === 'serial' || t === 'tvshow' || t === 'docuserial')) {
    return false;
  }
  return true;
}

function matchesItemTitle(item, ctx) {
  const titleMatched =
    isTitleRelevant(item.title, ctx.title, ctx.originalTitle) ||
    (item.name && isTitleRelevant(item.name, ctx.title, ctx.originalTitle)) ||
    (item.originalname && isTitleRelevant(item.originalname, ctx.title, ctx.originalTitle));
  if (!titleMatched) return false;

  // Если у фильма есть латинское оригинальное название, а в шапке раздачи до [...] указано другое латинское название — отсекаем чужой тайтл
  const origClean = String(ctx.originalTitle || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();
  if (origClean && /[a-z]{3,}/.test(origClean)) {
    const headerPart = String(item.title || '').split(/[\[(]/)[0];
    const segments = headerPart.split('/').map((s) => s.trim()).filter(Boolean);
    const latinSegments = segments.filter((seg) => /[a-z]{3,}/i.test(seg) && !/[а-яё]/i.test(seg));
    if (latinSegments.length > 0) {
      const hasMatch = latinSegments.some((seg) => isTitleRelevant(seg, ctx.originalTitle, ctx.originalTitle));
      if (!hasMatch) return false;
    }
  }

  return true;
}

function matchesSeriesSeason(item, seasonNum) {
  if (!seasonNum || seasonNum <= 0) return true;
  if (Array.isArray(item.seasons) && item.seasons.length > 0) {
    return item.seasons.some((s) => Number(s) === seasonNum);
  }
  const lower = String(item.title || '').toLowerCase();
  const singleSeason = lower.match(/(?:сезон|season)[:\s]*0?(\d+)(?!\s*[-–]\s*\d+)/i);
  if (singleSeason) {
    return parseInt(singleSeason[1], 10) === seasonNum;
  }
  const rangeSeason = lower.match(/(\d+)\s*[-–]\s*(\d+)\s*(?:сезон|seasons?)/i);
  if (rangeSeason) {
    const a = parseInt(rangeSeason[1], 10);
    const b = parseInt(rangeSeason[2], 10);
    return seasonNum >= a && seasonNum <= b;
  }
  return true;
}

function buildDisplayTitle(item, qualityLabel, isSingleEpisode, seasonNum) {
  const base = String(item.title || item.name || 'Torrent').trim();
  const tags = [];
  const vt = String(item.videotype || '').toLowerCase();
  if (vt && vt !== 'sdr') tags.push(vt.toUpperCase());
  if (Array.isArray(item.voices) && item.voices.length > 0) {
    tags.push(item.voices.slice(0, 2).join(', '));
  }
  if (seasonNum > 0 && !isSingleEpisode) {
    tags.push(`Сезон ${seasonNum} (пакет)`);
  }
  if (tags.length === 0) return base;
  const suffix = tags.join(' | ');
  if (base.toLowerCase().includes(suffix.toLowerCase())) return base;
  return `${base} [${suffix}]`;
}

function scoreTorrent(item, qualityLabel, maxHeight, isSingleEpisode) {
  let score = 0;
  if (isSingleEpisode) score += 2000;

  const h = qualityToHeight(qualityLabel);
  if (h <= maxHeight) {
    // Вес качества (2160/1440/1080/720/480) всегда выше бонусов сидов и озвучек
    score += h;
  } else {
    score += maxHeight - 500;
  }

  const vt = String(item.videotype || '').toLowerCase();
  if (vt === 'hdr' || vt === 'dolby vision') score += 15;

  const voices = Array.isArray(item.voices) ? item.voices : [];
  if (voices.length > 0) score += 25;

  const sid = Math.max(0, Number(item.sid) || 0);
  score += Math.min(80, Math.floor(Math.log2(sid + 1) * 12));

  const tracker = String(item.tracker || '').toLowerCase();
  if (tracker === 'rutracker' || tracker === 'rutor') score += 8;

  return score;
}

function collectTorrents(rawItems, ctx, settings, seasonNum, episodeNum, allowAdjacentYear) {
  const onlyRuBy = settings.onlyRuByTrackers !== false;
  const strictYear = settings.strictYear !== false;
  const titleYears = getTitleYearTokens(ctx.title, ctx.originalTitle);
  const maxHeight = getMaxHeight(settings);
  const isSeries = ctx.mediaType === 'tv';
  const byHash = new Map();

  for (let i = 0; i < rawItems.length; i++) {
    const item = rawItems[i];
    if (!item || !item.magnet) continue;

    const tracker = String(item.tracker || '').toLowerCase().trim();
    if (onlyRuBy && !RU_BY_TRACKERS.has(tracker)) continue;

    const infoHash = extractInfoHash(item.magnet);
    if (!infoHash) continue;

    if (!matchesMediaKind(item, isSeries)) continue;

    const lowerTitle = String(item.title || '').toLowerCase();
    if (CAM_REGEX.test(lowerTitle)) continue;
    if (!matchesYear(item, ctx.year, isSeries, strictYear, titleYears, allowAdjacentYear)) continue;
    if (!matchesItemTitle(item, ctx)) continue;
    if (isSeries && !matchesSeriesSeason(item, seasonNum)) continue;

    const qualityLabel = formatQualityLabel(item.quality, item.title);
    if (qualityToHeight(qualityLabel) > maxHeight) continue;

    const isSingleEpisode =
      isSeries && seasonNum > 0 && episodeNum > 0 && isEpisodeMatch(lowerTitle, seasonNum, episodeNum);

    const seeders = Math.max(0, Number(item.sid) || 0);
    const peers = Math.max(0, Number(item.pir) || 0);
    const sizeName = item.sizeName ? String(item.sizeName).trim() : '';
    const displayTitle = buildDisplayTitle(item, qualityLabel, isSingleEpisode, isSeries ? seasonNum : 0);
    const score = scoreTorrent(item, qualityLabel, maxHeight, isSingleEpisode);
    const itemTrackers = extractMagnetTrackers(item.magnet);

    const existing = byHash.get(infoHash);
    if (!existing) {
      const trackerTrackers = new Set(itemTrackers);
      const trackerSeedMap = new Map();
      if (tracker) trackerSeedMap.set(tracker, seeders);
      byHash.set(infoHash, {
        infoHash,
        bestItem: item,
        bestTracker: tracker,
        bestQuality: qualityLabel,
        bestSizeName: sizeName,
        bestDisplayTitle: displayTitle,
        bestScore: score,
        maxSeeders: seeders,
        maxPeers: peers,
        trackers: trackerTrackers,
        trackerSeedMap
      });
      continue;
    }

    for (let t = 0; t < itemTrackers.length && existing.trackers.size < MAX_MAGNET_TRACKERS; t++) {
      existing.trackers.add(itemTrackers[t]);
    }
    if (tracker) {
      const prevTrackerSeed = existing.trackerSeedMap.get(tracker) || 0;
      if (!existing.trackerSeedMap.has(tracker) || seeders > prevTrackerSeed) {
        existing.trackerSeedMap.set(tracker, seeders);
      }
    }
    if (seeders > existing.maxSeeders) existing.maxSeeders = seeders;
    if (peers > existing.maxPeers) existing.maxPeers = peers;

    if (score > existing.bestScore) {
      existing.bestItem = item;
      existing.bestTracker = tracker;
      existing.bestQuality = qualityLabel;
      if (sizeName) existing.bestSizeName = sizeName;
      existing.bestDisplayTitle = displayTitle;
      existing.bestScore = score;
    } else if (!existing.bestSizeName && sizeName) {
      existing.bestSizeName = sizeName;
    }
  }

  const mapped = [];
  for (const group of byHash.values()) {
    const sortedTrackerNames = Array.from(group.trackerSeedMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map((entry) => entry[0]);

    const metaParts = [];
    if (group.bestSizeName) metaParts.push(group.bestSizeName);
    const trackerLabel = formatMergedTrackerLabel(sortedTrackerNames);
    if (trackerLabel) metaParts.push(trackerLabel);
    metaParts.push(`S:${group.maxSeeders}`);

    mapped.push({
      name: group.bestDisplayTitle,
      title: group.bestDisplayTitle,
      url: buildMergedMagnet(group.bestItem.magnet, group.infoHash, group.trackers),
      infoHash: group.infoHash,
      quality: group.bestQuality,
      size: metaParts.join(' • '),
      language: 'ru',
      type: 'torrent',
      seeders: group.maxSeeders,
      peers: group.maxPeers,
      _score: group.bestScore
    });
  }

  return mapped;
}

function selectBalancedTorrents(sortedPool, limit) {
  if (sortedPool.length <= limit) return sortedPool;

  const buckets = { uhd: [], fhd: [], hd: [], other: [] };
  for (let i = 0; i < sortedPool.length; i++) {
    const entry = sortedPool[i];
    const h = qualityToHeight(entry.quality);
    if (h >= 1440) buckets.uhd.push(entry);
    else if (h >= 1080) buckets.fhd.push(entry);
    else if (h >= 720) buckets.hd.push(entry);
    else buckets.other.push(entry);
  }

  const selected = [];
  const pickedHashes = new Set();
  const pushBucket = (list, quota) => {
    const count = Math.min(quota, list.length);
    for (let i = 0; i < count && selected.length < limit; i++) {
      selected.push(list[i]);
      pickedHashes.add(list[i].infoHash);
    }
  };

  pushBucket(buckets.uhd, 7);
  pushBucket(buckets.fhd, 8);
  pushBucket(buckets.hd, 5);

  for (let i = 0; i < sortedPool.length && selected.length < limit; i++) {
    if (!pickedHashes.has(sortedPool[i].infoHash)) {
      selected.push(sortedPool[i]);
      pickedHashes.add(sortedPool[i].infoHash);
    }
  }

  selected.sort((a, b) => b._score - a._score);
  return selected;
}

function filterAndMapTorrents(rawItems, ctx, settings, seasonNum, episodeNum) {
  let mapped = collectTorrents(rawItems, ctx, settings, seasonNum, episodeNum, false);

  // Если при точном годе найдено слишком мало HD-раздач (< 3, например декабрьская мировая премьера
  // vs январский релиз в TMDB, как «Джентльмены» 2019/2020), проверяем допуск ±1 год
  const hdExactCount = mapped.filter((x) => qualityToHeight(x.quality) >= 720 && x.seeders > 0).length;
  if (hdExactCount < 3 && ctx.mediaType === 'movie' && ctx.year > 0) {
    const adjacentMapped = collectTorrents(rawItems, ctx, settings, seasonNum, episodeNum, true);
    const hdAdjCount = adjacentMapped.filter((x) => qualityToHeight(x.quality) >= 720 && x.seeders > 0).length;
    if (hdAdjCount > hdExactCount) {
      mapped = adjacentMapped;
    }
  }

  // Предпочитаем раздачи с живыми сидами; если таких нет, оставляем все найденные
  const withSeeders = mapped.filter((x) => x.seeders > 0);
  const seededPool = withSeeders.length > 0 ? withSeeders : mapped;

  // При наличии хотя бы одной раздачи >= 720p полностью отсекаем 480p / SD
  const hdPool = seededPool.filter((x) => qualityToHeight(x.quality) >= 720);
  const finalPool = hdPool.length > 0 ? hdPool : seededPool;

  finalPool.sort((a, b) => b._score - a._score);
  const balanced = selectBalancedTorrents(finalPool, MAX_RESULTS);
  return balanced.map(({ _score, ...clean }) => clean);
}

async function getStreams(tmdbId, mediaType, season, episode) {
  try {
    const settings = getSettings();
    const ctx = await fetchTmdbContext(tmdbId, mediaType, season, episode, settings);
    if (!ctx.title) return [];

    const servers = resolveCandidateServers(settings);
    const isSeries = ctx.mediaType === 'tv';
    // Для фильмов запрашиваем без type=movie, т.к. мультфильмы/документалки в JacRed
    // имеют типы multfilm/cartoon/documovie и отрезаются сервером при type=movie
    const typeParam = isSeries ? 'serial' : '';
    const seasonNum = season != null ? Number(season) : 0;
    const episodeNum = episode != null ? Number(episode) : 0;

    let res = await fetchFromMirrors(servers, ctx.title, typeParam, 0);
    let streams = filterAndMapTorrents(res.items, ctx, settings, seasonNum, episodeNum);

    if (streams.length === 0 && ctx.originalTitle && ctx.originalTitle !== ctx.title) {
      res = await fetchFromMirrors(servers, ctx.originalTitle, typeParam, 0);
      streams = filterAndMapTorrents(res.items, ctx, settings, seasonNum, episodeNum);
    }

    return streams;
  } catch (err) {
    console.error('[JacRed] getStreams error:', err && err.message ? err.message : err);
    return [];
  }
}

async function onSettings() {
  return [
    { type: 'header', label: 'Сервер JacRed' },
    {
      type: 'select',
      key: 'serverPreset',
      label: 'Публичный сервер',
      options: JACRED_PRESETS,
      defaultValue: 'auto'
    },
    {
      type: 'text',
      key: 'customServerUrl',
      label: 'Свой адрес сервера JacRed (необязательно)',
      placeholder: 'https://jr.maxvol.pro',
      description: 'Если заполнено, используется приоритетнее предустановленных зеркал.'
    },
    { type: 'header', label: 'Фильтры раздач' },
    {
      type: 'toggle',
      key: 'strictYear',
      label: 'Строгий фильтр по году (для фильмов)',
      defaultValue: true
    },
    {
      type: 'toggle',
      key: 'onlyRuByTrackers',
      label: 'Только российские и белорусские трекеры',
      defaultValue: true
    },
    {
      type: 'select',
      key: 'maxQuality',
      label: 'Максимальное качество',
      options: [
        { label: 'До 4K (2160p)', value: '4k' },
        { label: 'До 1080p', value: '1080' },
        { label: 'До 720p', value: '720' }
      ],
      defaultValue: '4k'
    },
    { type: 'header', label: 'TMDB' },
    {
      type: 'text',
      key: 'tmdbApiKey',
      label: 'Свой TMDB API Key (необязательно)',
      placeholder: 'Оставьте пустым, чтобы использовать ключ Nuvio',
      isPassword: true
    }
  ];
}

module.exports = { getStreams, onSettings };
