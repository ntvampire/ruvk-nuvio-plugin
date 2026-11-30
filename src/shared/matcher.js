// Общая логика фильтрации, матчинга серий и скоринга из SearchCoordinator.kt

export const MOVIE_STOP_WORDS = [
  'трейлер', 'тизер', 'trailer', 'teaser', 'обзор', 'реакция', 'разбор',
  'саундтрек', 'ost', 'клип', 'отрывок', 'сцена', 'съемки', 'со съемок', 'пародия',
  'shorts', 'шортс', 'тикток', 'tiktok', 'reels', 'рилс', 'смешные моменты',
  'лучшие моменты', 'нарезка', 'фрагмент', 'эдиты', 'edit', 'эдит', 'спойлеры'
];

export const CAM_REGEX =
  /\b(TS|TELESYNC|CAMRIP|CAM|HDCAM|TC|TELECINE|LINE)\b|экранк|экран|чистый звук|звук с ts|звук ts/i;

const VOICEOVERS = [
  ['дубляж', 'Дубляж'],
  ['дублированный', 'Дубляж'],
  ['red head sound', 'Red Head Sound'],
  ['rhs', 'Red Head Sound'],
  ['lostfilm', 'LostFilm'],
  ['кубик в кубе', 'Кубик в кубе'],
  ['hdrezka', 'HDRezka'],
  ['пифагор', 'Пифагор'],
  ['кураж бамбей', 'Кураж Бамбей'],
  ['newstudio', 'NewStudio'],
  ['tvshows', 'TVShows'],
  ['многоголосый', 'Многоголосый']
];

const STOP_PREPOSITIONS = new Set([
  'в', 'на', 'и', 'с', 'по', 'из', 'о', 'об', 'к', 'за', 'от', 'для', 'до', 'без',
  'the', 'a', 'an', 'of', 'in', 'on', 'at', 'to', 'for', 'with', 'by', 'and'
]);

export function normalizeForMatch(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9\s]/g, ' ')
    .trim();
}

export function hasStopWordsOrCam(lowerTitle) {
  for (let i = 0; i < MOVIE_STOP_WORDS.length; i++) {
    if (lowerTitle.includes(MOVIE_STOP_WORDS[i])) return true;
  }
  return CAM_REGEX.test(lowerTitle);
}

export function isTitleRelevant(videoTitle, movieTitle, originalTitle) {
  const cleanVideo = normalizeForMatch(videoTitle);
  const targets = [movieTitle];
  if (originalTitle && originalTitle !== movieTitle) {
    targets.push(originalTitle);
  }

  for (let i = 0; i < targets.length; i++) {
    const cleanTarget = normalizeForMatch(targets[i]);
    if (!cleanTarget) continue;

    if (cleanVideo.includes(cleanTarget)) {
      return true;
    }

    const keywords = cleanTarget
      .split(/\s+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 2 && !STOP_PREPOSITIONS.has(w));

    if (keywords.length === 0) continue;

    const firstKeyword = keywords[0];
    if (cleanVideo.includes(firstKeyword)) {
      if (keywords.length === 1) return true;
      let matchedCount = 0;
      for (let j = 0; j < keywords.length; j++) {
        if (cleanVideo.includes(keywords[j])) matchedCount++;
      }
      if (matchedCount >= Math.max(1, Math.floor(keywords.length / 2))) {
        return true;
      }
    }
  }

  return false;
}

export function hasConflictingSeason(lowerTitle, seasonNumber) {
  const re = /(?:^|[^0-9a-zа-яё])(\d+)\s*(?:сезон|сез|season)(?:$|[^0-9a-zа-яё])/i;
  const m = lowerTitle.match(re);
  if (!m) return false;
  const found = parseInt(m[1], 10);
  return Number.isFinite(found) && found !== seasonNumber;
}

export function hasExplicitSeason(lowerTitle, seasonNumber) {
  const re = new RegExp(`(?:^|[^0-9a-zа-яё])0?${seasonNumber}\\s*(?:сезон|сез|season)(?:$|[^0-9a-zа-яё])`, 'i');
  return re.test(lowerTitle);
}

export function isEpisodeMatch(lowerTitle, seasonNumber, episodeNumber) {
  if (lowerTitle.includes('все серии') || lowerTitle.includes('серии подряд')) {
    return false;
  }
  if (hasConflictingSeason(lowerTitle, seasonNumber)) {
    return false;
  }

  const sxxExx = new RegExp(
    `(?:^|[^0-9a-zа-яё])s0?${seasonNumber}\\s*e0?${episodeNumber}(?:$|[^0-9a-zа-яё])`,
    'i'
  );
  if (sxxExx.test(lowerTitle)) return true;

  const ep1 = new RegExp(
    `(?:сери[яиею]|сер|выпуск|эпизод|ep)[\\s#№:]*0?${episodeNumber}(?:$|[^0-9])`,
    'i'
  );
  const ep2 = new RegExp(
    `(?:^|[^0-9])0?${episodeNumber}[\\s-]*(?:сери[яиею]|сер|выпуск|эпизод|ep)(?:$|[^0-9a-zа-яё])`,
    'i'
  );
  return ep1.test(lowerTitle) || ep2.test(lowerTitle);
}

export function isPlaylistEpisodeMatch(lowerTitle, seasonNumber, episodeNumber, playlistHasSeason) {
  if (isEpisodeMatch(lowerTitle, seasonNumber, episodeNumber)) return true;
  if (!playlistHasSeason || hasConflictingSeason(lowerTitle, seasonNumber)) return false;
  if (lowerTitle.includes('все серии') || lowerTitle.includes('серии подряд')) return false;
  const bareEp = new RegExp(`(?:^|\\s)0?${episodeNumber}(?:\\.|\\s|-|$)`, 'i');
  return bareEp.test(lowerTitle);
}

export function isValidDuration(durationSeconds, targetSeconds, isEpisode, allowZeroDuration) {
  if (allowZeroDuration && durationSeconds === 0) return true;
  if (targetSeconds > 0) {
    const factorMin = isEpisode ? 0.40 : 0.50;
    const factorMax = isEpisode ? 1.60 : 1.50;
    return (
      durationSeconds >= Math.floor(targetSeconds * factorMin) &&
      durationSeconds <= Math.floor(targetSeconds * factorMax)
    );
  }
  return isEpisode
    ? durationSeconds > 10 * 60 && durationSeconds <= 110 * 60
    : durationSeconds > 35 * 60;
}

export function detectVoiceover(lowerTitle) {
  for (let i = 0; i < VOICEOVERS.length; i++) {
    if (lowerTitle.includes(VOICEOVERS[i][0])) {
      return VOICEOVERS[i][1];
    }
  }
  return null;
}

export function qualityToHeight(quality) {
  const q = String(quality || '').toLowerCase();
  if (q.includes('4k') || q.includes('2160')) return 2160;
  if (q.includes('2k') || q.includes('1440')) return 1440;
  if (q.includes('1080')) return 1080;
  if (q.includes('720')) return 720;
  if (q.includes('480')) return 480;
  if (q.includes('360')) return 360;
  return 0;
}

export function getMaxSupportedHeight(settings = {}) {
  const pref = String(settings.maxQuality || '1080').toLowerCase();
  if (pref === '4k' || pref === '2160') return 2160;
  if (pref === '720') return 720;
  return 1080;
}

export function calculateMovieScore(lowerTitle, year, quality, voiceover, maxSupportedHeight, platform) {
  let score = 0;
  if (year > 0 && lowerTitle.includes(String(year))) score += 25;
  if (voiceover) score += 30;

  // VK 4K жмётся в 8-bit H.264 без тономаппинга — не завышаем приоритет выше 1080p
  const rawHeight = qualityToHeight(quality);
  const effectiveHeight = platform === 'vk' && quality === '4K' ? 1080 : rawHeight;
  if (effectiveHeight <= maxSupportedHeight) {
    score += Math.floor(effectiveHeight / 10);
  } else {
    score += Math.floor(maxSupportedHeight / 10) - 20;
  }
  return score;
}

export function calculateEpisodeScore(
  lowerTitle,
  seasonNumber,
  episodeNumber,
  quality,
  voiceover,
  maxSupportedHeight,
  platform
) {
  let score = 0;
  const sPad = String(seasonNumber).padStart(2, '0');
  const ePad = String(episodeNumber).padStart(2, '0');

  if (lowerTitle.includes(`s${sPad}e${ePad}`) || lowerTitle.includes(`s${seasonNumber}e${episodeNumber}`)) {
    score += 35;
  } else if (lowerTitle.includes(`${seasonNumber} сезон`) && lowerTitle.includes(`${episodeNumber} серия`)) {
    score += 40;
  } else if (lowerTitle.includes(`${episodeNumber} серия`)) {
    score += 25;
  }

  if (voiceover) score += 30;

  const rawHeight = qualityToHeight(quality);
  const effectiveHeight = platform === 'vk' && quality === '4K' ? 1080 : rawHeight;
  if (effectiveHeight <= maxSupportedHeight) {
    score += Math.floor(effectiveHeight / 10);
  } else {
    score += Math.floor(maxSupportedHeight / 10) - 20;
  }
  return score;
}

export function extractYearsFromText(text) {
  const matches = String(text || '').match(/(?:^|[^0-9])(19\d{2}|20[0-3]\d)(?=$|[^0-9])/g);
  if (!matches) return [];
  const years = [];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i].match(/(19\d{2}|20[0-3]\d)/);
    if (m) years.push(parseInt(m[1], 10));
  }
  return years;
}

export function getTitleYearTokens(title, originalTitle) {
  return new Set([
    ...extractYearsFromText(title),
    ...extractYearsFromText(originalTitle)
  ]);
}

export function isMovieYearMatch(primaryText, targetYear, strictYear, titleYears = null, secondaryText = '') {
  if (!targetYear || targetYear <= 0) return true;

  const filterOutTitleTokens = (arr) => {
    if (!titleYears || titleYears.size === 0) return arr;
    const nonTitle = arr.filter((y) => !titleYears.has(y) || y === targetYear);
    return nonTitle;
  };

  const primaryYears = filterOutTitleTokens(extractYearsFromText(primaryText));

  // Если в самом заголовке явно указаны годы, но нужного года среди них нет — это другой фильм
  if (primaryYears.length > 0 && !primaryYears.includes(targetYear)) {
    return false;
  }

  if (primaryYears.includes(targetYear)) {
    return true;
  }

  // Вторичный текст (например описание Rutube): проверяем, если в заголовке не было года
  if (secondaryText) {
    const secondaryYears = filterOutTitleTokens(extractYearsFromText(secondaryText));
    if (secondaryYears.length > 0) {
      return secondaryYears.includes(targetYear);
    }
  }

  // Год нигде не указан: в строгом режиме отклоняем, в мягком — пропускаем
  return !strictYear;
}

export function buildMovieQueries(title, year, originalTitle, strictYear = true) {
  const queries = [];
  if (year > 0) {
    queries.push(`${title} ${year}`);
    if (!strictYear) {
      queries.push(`${title} фильм`);
    }
  }
  if (!strictYear || !year || year <= 0) {
    queries.push(title);
  }
  if (originalTitle && originalTitle !== title) {
    if (year > 0) queries.push(`${originalTitle} ${year}`);
  }
  if (strictYear && year > 0) {
    queries.push(`${title} ${year} фильм`);
  }
  return queries;
}

export function buildEpisodeQueries(title, seasonNumber, episodeNumber, originalTitle) {
  const sPad = String(seasonNumber).padStart(2, '0');
  const ePad = String(episodeNumber).padStart(2, '0');
  const queries = [
    `${title} ${seasonNumber} сезон ${episodeNumber} серия`,
    `${title} s${sPad}e${ePad}`,
    `${title} ${episodeNumber} серия`
  ];
  if (originalTitle && originalTitle !== title) {
    queries.push(`${originalTitle} s${sPad}e${ePad}`);
  }
  return queries;
}

export function formatStreamTitle(rawTitle, voiceover) {
  if (!voiceover) return rawTitle;
  const lower = String(rawTitle || '').toLowerCase();
  if (lower.includes(voiceover.toLowerCase())) return rawTitle;
  return `${rawTitle} [${voiceover}]`;
}

export function formatDurationLabel(seconds) {
  const total = Math.floor(Number(seconds) || 0);
  if (total <= 0) return null;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h > 0) return `${h}ч ${String(m).padStart(2, '0')}м`;
  return `${Math.max(1, m)}м`;
}

export function buildStreamResult({
  rawTitle,
  voiceover,
  url,
  quality,
  durationSeconds,
  headers,
  score
}) {
  const displayTitle = formatStreamTitle(rawTitle, voiceover);
  const durationLabel = formatDurationLabel(durationSeconds);
  const out = {
    name: displayTitle,
    title: displayTitle,
    url,
    quality,
    language: 'ru',
    _score: score
  };
  if (durationLabel) out.size = durationLabel;
  if (headers) out.headers = headers;
  return out;
}

export function appendUniqueStreams(target, seenUrls, entries, maxSources) {
  for (let i = 0; i < entries.length; i++) {
    if (target.length >= maxSources) break;
    const item = entries[i];
    if (!seenUrls.has(item.url)) {
      seenUrls.add(item.url);
      target.push(item);
    }
  }
}

export function shouldStopEarly(results) {
  if (results.length < 3) return false;
  return results.some((r) => qualityToHeight(r.quality) >= 720);
}
