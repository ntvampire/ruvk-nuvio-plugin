/**
 * vkvideo - Nuvio provider (Ru-VK-Tube)
 */
var __getOwnPropSymbols = Object.getOwnPropertySymbols;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __propIsEnum = Object.prototype.propertyIsEnumerable;
var __objRest = (source, exclude) => {
  var target = {};
  for (var prop in source)
    if (__hasOwnProp.call(source, prop) && exclude.indexOf(prop) < 0)
      target[prop] = source[prop];
  if (source != null && __getOwnPropSymbols)
    for (var prop of __getOwnPropSymbols(source)) {
      if (exclude.indexOf(prop) < 0 && __propIsEnum.call(source, prop))
        target[prop] = source[prop];
    }
  return target;
};
var __async = (__this, __arguments, generator) => {
  return new Promise((resolve, reject) => {
    var fulfilled = (value) => {
      try {
        step(generator.next(value));
      } catch (e) {
        reject(e);
      }
    };
    var rejected = (value) => {
      try {
        step(generator.throw(value));
      } catch (e) {
        reject(e);
      }
    };
    var step = (x) => x.done ? resolve(x.value) : Promise.resolve(x.value).then(fulfilled, rejected);
    step((generator = generator.apply(__this, __arguments)).next());
  });
};

// src/shared/encoding.js
var CP1251_EXT = [
  1026,
  1027,
  8218,
  1107,
  8222,
  8230,
  8224,
  8225,
  8364,
  8240,
  1033,
  8249,
  1034,
  1036,
  1035,
  1039,
  1106,
  8216,
  8217,
  8220,
  8221,
  8226,
  8211,
  8212,
  152,
  8482,
  1113,
  8250,
  1114,
  1116,
  1115,
  1119,
  160,
  1038,
  1118,
  1032,
  164,
  1168,
  166,
  167,
  1025,
  169,
  1028,
  171,
  172,
  173,
  174,
  1031,
  176,
  177,
  1030,
  1110,
  1169,
  181,
  182,
  183,
  1105,
  8470,
  1108,
  187,
  1112,
  1029,
  1109,
  1111
];
function decodeWin1251(bytes) {
  const chunks = [];
  let current = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    let code;
    if (b < 128) {
      code = b;
    } else if (b >= 192) {
      code = 1040 + (b - 192);
    } else {
      code = CP1251_EXT[b - 128];
    }
    current += String.fromCharCode(code);
    if (current.length >= 4096) {
      chunks.push(current);
      current = "";
    }
  }
  if (current) chunks.push(current);
  return chunks.join("");
}
function isValidUtf8(bytes) {
  let i = 0;
  let hasMultibyte = false;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 128) {
      i++;
      continue;
    }
    hasMultibyte = true;
    if ((b & 224) === 192) {
      if (i + 1 >= bytes.length || (bytes[i + 1] & 192) !== 128 || b < 194) return false;
      i += 2;
    } else if ((b & 240) === 224) {
      if (i + 2 >= bytes.length || (bytes[i + 1] & 192) !== 128 || (bytes[i + 2] & 192) !== 128) {
        return false;
      }
      i += 3;
    } else if ((b & 248) === 240) {
      if (i + 3 >= bytes.length || (bytes[i + 1] & 192) !== 128 || (bytes[i + 2] & 192) !== 128 || (bytes[i + 3] & 192) !== 128 || b > 244) {
        return false;
      }
      i += 4;
    } else {
      return false;
    }
  }
  return hasMultibyte;
}
function decodeUtf8(bytes) {
  const chunks = [];
  let current = "";
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 128) {
      current += String.fromCharCode(b);
      i++;
    } else if ((b & 224) === 192 && i + 1 < bytes.length) {
      const cp = (b & 31) << 6 | bytes[i + 1] & 63;
      current += String.fromCharCode(cp);
      i += 2;
    } else if ((b & 240) === 224 && i + 2 < bytes.length) {
      const cp = (b & 15) << 12 | (bytes[i + 1] & 63) << 6 | bytes[i + 2] & 63;
      current += String.fromCharCode(cp);
      i += 3;
    } else if ((b & 248) === 240 && i + 3 < bytes.length) {
      let cp = (b & 7) << 18 | (bytes[i + 1] & 63) << 12 | (bytes[i + 2] & 63) << 6 | bytes[i + 3] & 63;
      cp -= 65536;
      current += String.fromCharCode(55296 + (cp >> 10), 56320 + (cp & 1023));
      i += 4;
    } else {
      current += "\uFFFD";
      i++;
    }
    if (current.length >= 4096) {
      chunks.push(current);
      current = "";
    }
  }
  if (current) chunks.push(current);
  return chunks.join("");
}
function readResponseText(response, fallbackEncoding = "utf-8") {
  return __async(this, null, function* () {
    const contentType = response.headers && typeof response.headers.get === "function" ? (response.headers.get("content-type") || "").toLowerCase() : "";
    if (typeof response.arrayBuffer === "function") {
      const buffer = yield response.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      if (isValidUtf8(bytes)) {
        return decodeUtf8(bytes);
      }
      if (contentType.includes("1251") || fallbackEncoding === "windows-1251") {
        return decodeWin1251(bytes);
      }
      return decodeUtf8(bytes);
    }
    return yield response.text();
  });
}
var NAMED_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  laquo: "\xAB",
  raquo: "\xBB",
  mdash: "\u2014",
  ndash: "\u2013",
  hellip: "\u2026"
};
function cleanHtmlEntities(text) {
  if (!text) return "";
  return String(text).replace(/&#(\d+);/g, (_, dec) => {
    const code = parseInt(dec, 10);
    return Number.isFinite(code) ? String.fromCharCode(code) : _;
  }).replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
    const code = parseInt(hex, 16);
    return Number.isFinite(code) ? String.fromCharCode(code) : _;
  }).replace(/&([a-z]+);/gi, (full, name) => {
    const key = name.toLowerCase();
    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, key) ? NAMED_ENTITIES[key] : full;
  }).trim();
}

// src/shared/matcher.js
var MOVIE_STOP_WORDS = [
  "\u0442\u0440\u0435\u0439\u043B\u0435\u0440",
  "\u0442\u0438\u0437\u0435\u0440",
  "trailer",
  "teaser",
  "\u043E\u0431\u0437\u043E\u0440",
  "\u0440\u0435\u0430\u043A\u0446\u0438\u044F",
  "\u0440\u0430\u0437\u0431\u043E\u0440",
  "\u0441\u0430\u0443\u043D\u0434\u0442\u0440\u0435\u043A",
  "ost",
  "\u043A\u043B\u0438\u043F",
  "\u043E\u0442\u0440\u044B\u0432\u043E\u043A",
  "\u0441\u0446\u0435\u043D\u0430",
  "\u0441\u044A\u0435\u043C\u043A\u0438",
  "\u0441\u043E \u0441\u044A\u0435\u043C\u043E\u043A",
  "\u043F\u0430\u0440\u043E\u0434\u0438\u044F",
  "shorts",
  "\u0448\u043E\u0440\u0442\u0441",
  "\u0442\u0438\u043A\u0442\u043E\u043A",
  "tiktok",
  "reels",
  "\u0440\u0438\u043B\u0441",
  "\u0441\u043C\u0435\u0448\u043D\u044B\u0435 \u043C\u043E\u043C\u0435\u043D\u0442\u044B",
  "\u043B\u0443\u0447\u0448\u0438\u0435 \u043C\u043E\u043C\u0435\u043D\u0442\u044B",
  "\u043D\u0430\u0440\u0435\u0437\u043A\u0430",
  "\u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442",
  "\u044D\u0434\u0438\u0442\u044B",
  "edit",
  "\u044D\u0434\u0438\u0442",
  "\u0441\u043F\u043E\u0439\u043B\u0435\u0440\u044B"
];
var CAM_REGEX = /\b(TS|TELESYNC|CAMRIP|CAM|HDCAM|TC|TELECINE|LINE)\b|экранк|экран|чистый звук|звук с ts|звук ts/i;
var VOICEOVERS = [
  ["\u0434\u0443\u0431\u043B\u044F\u0436", "\u0414\u0443\u0431\u043B\u044F\u0436"],
  ["\u0434\u0443\u0431\u043B\u0438\u0440\u043E\u0432\u0430\u043D\u043D\u044B\u0439", "\u0414\u0443\u0431\u043B\u044F\u0436"],
  ["red head sound", "Red Head Sound"],
  ["rhs", "Red Head Sound"],
  ["lostfilm", "LostFilm"],
  ["\u043A\u0443\u0431\u0438\u043A \u0432 \u043A\u0443\u0431\u0435", "\u041A\u0443\u0431\u0438\u043A \u0432 \u043A\u0443\u0431\u0435"],
  ["hdrezka", "HDRezka"],
  ["\u043F\u0438\u0444\u0430\u0433\u043E\u0440", "\u041F\u0438\u0444\u0430\u0433\u043E\u0440"],
  ["\u043A\u0443\u0440\u0430\u0436 \u0431\u0430\u043C\u0431\u0435\u0439", "\u041A\u0443\u0440\u0430\u0436 \u0411\u0430\u043C\u0431\u0435\u0439"],
  ["newstudio", "NewStudio"],
  ["tvshows", "TVShows"],
  ["\u043C\u043D\u043E\u0433\u043E\u0433\u043E\u043B\u043E\u0441\u044B\u0439", "\u041C\u043D\u043E\u0433\u043E\u0433\u043E\u043B\u043E\u0441\u044B\u0439"]
];
var STOP_PREPOSITIONS = /* @__PURE__ */ new Set([
  "\u0432",
  "\u043D\u0430",
  "\u0438",
  "\u0441",
  "\u043F\u043E",
  "\u0438\u0437",
  "\u043E",
  "\u043E\u0431",
  "\u043A",
  "\u0437\u0430",
  "\u043E\u0442",
  "\u0434\u043B\u044F",
  "\u0434\u043E",
  "\u0431\u0435\u0437",
  "the",
  "a",
  "an",
  "of",
  "in",
  "on",
  "at",
  "to",
  "for",
  "with",
  "by",
  "and"
]);
function normalizeForMatch(text) {
  return String(text || "").toLowerCase().replace(/ё/g, "\u0435").replace(/[^a-zа-я0-9\s]/g, " ").trim();
}
function hasStopWordsOrCam(lowerTitle) {
  for (let i = 0; i < MOVIE_STOP_WORDS.length; i++) {
    if (lowerTitle.includes(MOVIE_STOP_WORDS[i])) return true;
  }
  return CAM_REGEX.test(lowerTitle);
}
function isTitleRelevant(videoTitle, movieTitle, originalTitle) {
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
    const keywords = cleanTarget.split(/\s+/).map((w) => w.trim()).filter((w) => w.length >= 2 && !STOP_PREPOSITIONS.has(w));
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
function hasConflictingSeason(lowerTitle, seasonNumber) {
  const re = /(?:^|[^0-9a-zа-яё])(\d+)\s*(?:сезон|сез|season)(?:$|[^0-9a-zа-яё])/i;
  const m = lowerTitle.match(re);
  if (!m) return false;
  const found = parseInt(m[1], 10);
  return Number.isFinite(found) && found !== seasonNumber;
}
function isEpisodeMatch(lowerTitle, seasonNumber, episodeNumber) {
  if (lowerTitle.includes("\u0432\u0441\u0435 \u0441\u0435\u0440\u0438\u0438") || lowerTitle.includes("\u0441\u0435\u0440\u0438\u0438 \u043F\u043E\u0434\u0440\u044F\u0434")) {
    return false;
  }
  if (hasConflictingSeason(lowerTitle, seasonNumber)) {
    return false;
  }
  const sxxExx = new RegExp(
    `(?:^|[^0-9a-z\u0430-\u044F\u0451])s0?${seasonNumber}\\s*e0?${episodeNumber}(?:$|[^0-9a-z\u0430-\u044F\u0451])`,
    "i"
  );
  if (sxxExx.test(lowerTitle)) return true;
  const ep1 = new RegExp(
    `(?:\u0441\u0435\u0440\u0438[\u044F\u0438\u0435\u044E]|\u0441\u0435\u0440|\u0432\u044B\u043F\u0443\u0441\u043A|\u044D\u043F\u0438\u0437\u043E\u0434|ep)[\\s#\u2116:]*0?${episodeNumber}(?:$|[^0-9])`,
    "i"
  );
  const ep2 = new RegExp(
    `(?:^|[^0-9])0?${episodeNumber}[\\s-]*(?:\u0441\u0435\u0440\u0438[\u044F\u0438\u0435\u044E]|\u0441\u0435\u0440|\u0432\u044B\u043F\u0443\u0441\u043A|\u044D\u043F\u0438\u0437\u043E\u0434|ep)(?:$|[^0-9a-z\u0430-\u044F\u0451])`,
    "i"
  );
  return ep1.test(lowerTitle) || ep2.test(lowerTitle);
}
function isValidDuration(durationSeconds, targetSeconds, isEpisode, allowZeroDuration) {
  if (allowZeroDuration && durationSeconds === 0) return true;
  if (targetSeconds > 0) {
    const factorMin = isEpisode ? 0.4 : 0.5;
    const factorMax = isEpisode ? 1.6 : 1.5;
    return durationSeconds >= Math.floor(targetSeconds * factorMin) && durationSeconds <= Math.floor(targetSeconds * factorMax);
  }
  return isEpisode ? durationSeconds > 10 * 60 && durationSeconds <= 110 * 60 : durationSeconds > 35 * 60;
}
function detectVoiceover(lowerTitle) {
  for (let i = 0; i < VOICEOVERS.length; i++) {
    if (lowerTitle.includes(VOICEOVERS[i][0])) {
      return VOICEOVERS[i][1];
    }
  }
  return null;
}
function qualityToHeight(quality) {
  const q = String(quality || "").toLowerCase();
  if (q.includes("4k") || q.includes("2160")) return 2160;
  if (q.includes("2k") || q.includes("1440")) return 1440;
  if (q.includes("1080")) return 1080;
  if (q.includes("720")) return 720;
  if (q.includes("480")) return 480;
  if (q.includes("360")) return 360;
  return 0;
}
function getMaxSupportedHeight(settings = {}) {
  const pref = String(settings.maxQuality || "1080").toLowerCase();
  if (pref === "4k" || pref === "2160") return 2160;
  if (pref === "720") return 720;
  return 1080;
}
function calculateMovieScore(lowerTitle, year, quality, voiceover, maxSupportedHeight, platform) {
  let score = 0;
  if (year > 0 && lowerTitle.includes(String(year))) score += 25;
  if (voiceover) score += 30;
  const rawHeight = qualityToHeight(quality);
  const effectiveHeight = platform === "vk" && quality === "4K" ? 1080 : rawHeight;
  if (effectiveHeight <= maxSupportedHeight) {
    score += Math.floor(effectiveHeight / 10);
  } else {
    score += Math.floor(maxSupportedHeight / 10) - 20;
  }
  return score;
}
function calculateEpisodeScore(lowerTitle, seasonNumber, episodeNumber, quality, voiceover, maxSupportedHeight, platform) {
  let score = 0;
  const sPad = String(seasonNumber).padStart(2, "0");
  const ePad = String(episodeNumber).padStart(2, "0");
  if (lowerTitle.includes(`s${sPad}e${ePad}`) || lowerTitle.includes(`s${seasonNumber}e${episodeNumber}`)) {
    score += 35;
  } else if (lowerTitle.includes(`${seasonNumber} \u0441\u0435\u0437\u043E\u043D`) && lowerTitle.includes(`${episodeNumber} \u0441\u0435\u0440\u0438\u044F`)) {
    score += 40;
  } else if (lowerTitle.includes(`${episodeNumber} \u0441\u0435\u0440\u0438\u044F`)) {
    score += 25;
  }
  if (voiceover) score += 30;
  const rawHeight = qualityToHeight(quality);
  const effectiveHeight = platform === "vk" && quality === "4K" ? 1080 : rawHeight;
  if (effectiveHeight <= maxSupportedHeight) {
    score += Math.floor(effectiveHeight / 10);
  } else {
    score += Math.floor(maxSupportedHeight / 10) - 20;
  }
  return score;
}
function extractYearsFromText(text) {
  const matches = String(text || "").match(/(?:^|[^0-9])(19\d{2}|20[0-3]\d)(?=$|[^0-9])/g);
  if (!matches) return [];
  const years = [];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i].match(/(19\d{2}|20[0-3]\d)/);
    if (m) years.push(parseInt(m[1], 10));
  }
  return years;
}
function getTitleYearTokens(title, originalTitle) {
  return /* @__PURE__ */ new Set([
    ...extractYearsFromText(title),
    ...extractYearsFromText(originalTitle)
  ]);
}
function isMovieYearMatch(primaryText, targetYear, strictYear, titleYears = null, secondaryText = "") {
  if (!targetYear || targetYear <= 0) return true;
  const filterOutTitleTokens = (arr) => {
    if (!titleYears || titleYears.size === 0) return arr;
    const nonTitle = arr.filter((y) => !titleYears.has(y) || y === targetYear);
    return nonTitle;
  };
  const primaryYears = filterOutTitleTokens(extractYearsFromText(primaryText));
  if (primaryYears.length > 0 && !primaryYears.includes(targetYear)) {
    return false;
  }
  if (primaryYears.includes(targetYear)) {
    return true;
  }
  if (secondaryText) {
    const secondaryYears = filterOutTitleTokens(extractYearsFromText(secondaryText));
    if (secondaryYears.length > 0) {
      return secondaryYears.includes(targetYear);
    }
  }
  return !strictYear;
}
function buildMovieQueries(title, year, originalTitle, strictYear = true) {
  const queries = [];
  if (year > 0) {
    queries.push(`${title} ${year}`);
    if (!strictYear) {
      queries.push(`${title} \u0444\u0438\u043B\u044C\u043C`);
    }
  }
  if (!strictYear || !year || year <= 0) {
    queries.push(title);
  }
  if (originalTitle && originalTitle !== title) {
    if (year > 0) queries.push(`${originalTitle} ${year}`);
  }
  if (strictYear && year > 0) {
    queries.push(`${title} ${year} \u0444\u0438\u043B\u044C\u043C`);
  }
  return queries;
}
function buildEpisodeQueries(title, seasonNumber, episodeNumber, originalTitle) {
  const sPad = String(seasonNumber).padStart(2, "0");
  const ePad = String(episodeNumber).padStart(2, "0");
  const queries = [
    `${title} ${seasonNumber} \u0441\u0435\u0437\u043E\u043D ${episodeNumber} \u0441\u0435\u0440\u0438\u044F`,
    `${title} s${sPad}e${ePad}`,
    `${title} ${episodeNumber} \u0441\u0435\u0440\u0438\u044F`
  ];
  if (originalTitle && originalTitle !== title) {
    queries.push(`${originalTitle} s${sPad}e${ePad}`);
  }
  return queries;
}
function formatStreamTitle(rawTitle, voiceover) {
  if (!voiceover) return rawTitle;
  const lower = String(rawTitle || "").toLowerCase();
  if (lower.includes(voiceover.toLowerCase())) return rawTitle;
  return `${rawTitle} [${voiceover}]`;
}
function formatDurationLabel(seconds) {
  const total = Math.floor(Number(seconds) || 0);
  if (total <= 0) return null;
  const h = Math.floor(total / 3600);
  const m = Math.floor(total % 3600 / 60);
  if (h > 0) return `${h}\u0447 ${String(m).padStart(2, "0")}\u043C`;
  return `${Math.max(1, m)}\u043C`;
}
function buildStreamResult({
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
    language: "ru",
    _score: score
  };
  if (durationLabel) out.size = durationLabel;
  if (headers) out.headers = headers;
  return out;
}
function appendUniqueStreams(target, seenUrls, entries, maxSources) {
  for (let i = 0; i < entries.length; i++) {
    if (target.length >= maxSources) break;
    const item = entries[i];
    if (!seenUrls.has(item.url)) {
      seenUrls.add(item.url);
      target.push(item);
    }
  }
}
function shouldStopEarly(results) {
  if (results.length < 3) return false;
  return results.some((r) => qualityToHeight(r.quality) >= 720);
}

// src/shared/settings.js
function getSettings() {
  if (typeof globalThis !== "undefined" && globalThis.SCRAPER_SETTINGS) {
    return globalThis.SCRAPER_SETTINGS;
  }
  return {};
}
function onSettings() {
  return __async(this, null, function* () {
    return [
      { type: "header", label: "TMDB" },
      {
        type: "text",
        key: "tmdbApiKey",
        label: "\u0421\u0432\u043E\u0439 TMDB API Key (\u043D\u0435\u043E\u0431\u044F\u0437\u0430\u0442\u0435\u043B\u044C\u043D\u043E)",
        placeholder: "\u041E\u0441\u0442\u0430\u0432\u044C\u0442\u0435 \u043F\u0443\u0441\u0442\u044B\u043C, \u0447\u0442\u043E\u0431\u044B \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u044C \u043A\u043B\u044E\u0447 Nuvio",
        description: "\u0418\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442\u0441\u044F \u0434\u043B\u044F \u043F\u043E\u043B\u0443\u0447\u0435\u043D\u0438\u044F \u0440\u0443\u0441\u0441\u043A\u043E\u0433\u043E \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044F, \u0433\u043E\u0434\u0430 \u0438 \u0434\u043B\u0438\u0442\u0435\u043B\u044C\u043D\u043E\u0441\u0442\u0438 \u0444\u0438\u043B\u044C\u043C\u0430.",
        isPassword: true
      },
      { type: "header", label: "\u0424\u0438\u043B\u044C\u0442\u0440\u044B \u0438 \u043A\u0430\u0447\u0435\u0441\u0442\u0432\u043E" },
      {
        type: "toggle",
        key: "strictYear",
        label: "\u0421\u0442\u0440\u043E\u0433\u0438\u0439 \u0444\u0438\u043B\u044C\u0442\u0440 \u043F\u043E \u0433\u043E\u0434\u0443 (\u0434\u043B\u044F \u0444\u0438\u043B\u044C\u043C\u043E\u0432)",
        defaultValue: true
      },
      {
        type: "select",
        key: "maxQuality",
        label: "\u041F\u0440\u0438\u043E\u0440\u0438\u0442\u0435\u0442\u043D\u043E\u0435 \u0440\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u0438\u0435",
        options: [
          { label: "\u0414\u043E 1080p (\u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0443\u0435\u0442\u0441\u044F)", value: "1080" },
          { label: "\u0414\u043E 4K (2160p)", value: "4k" },
          { label: "\u0414\u043E 720p", value: "720" }
        ],
        defaultValue: "1080"
      }
    ];
  });
}

// src/shared/tmdb.js
var DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
function resolveTmdbApiKey(settings = {}) {
  const customKey = settings && typeof settings.tmdbApiKey === "string" ? settings.tmdbApiKey.trim() : "";
  if (customKey) return customKey;
  if (typeof globalThis !== "undefined" && typeof globalThis.TMDB_API_KEY === "string") {
    return globalThis.TMDB_API_KEY.trim();
  }
  return "";
}
function normalizeMediaType(mediaType) {
  const lower = String(mediaType || "").toLowerCase();
  return lower === "tv" || lower === "series" || lower === "show" ? "tv" : "movie";
}
function parseYear(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return 0;
  const match = dateStr.match(/^(\d{4})/);
  return match ? parseInt(match[1], 10) : 0;
}
function cleanExternalId(rawId) {
  return String(rawId || "").trim().replace(/^(tmdb|movie|series|tv):/i, "").replace(/^tmdb\//i, "").split(":")[0].split("/")[0].trim();
}
function resolveImdbToTmdbId(imdbId, normalizedType, apiKey) {
  return __async(this, null, function* () {
    const findUrl = `https://api.themoviedb.org/3/find/${encodeURIComponent(
      imdbId
    )}?api_key=${encodeURIComponent(apiKey)}&external_source=imdb_id&language=ru-RU`;
    const resp = yield fetch(findUrl, {
      headers: { "User-Agent": DEFAULT_USER_AGENT }
    });
    if (!resp.ok) {
      throw new Error(`TMDB find HTTP ${resp.status} for ${imdbId}`);
    }
    const data = JSON.parse(yield readResponseText(resp, "utf-8"));
    const list = normalizedType === "tv" ? data.tv_results : data.movie_results;
    const fallbackList = normalizedType === "tv" ? data.movie_results : data.tv_results;
    const hit = Array.isArray(list) && list[0] || Array.isArray(fallbackList) && fallbackList[0] || null;
    if (!hit || !hit.id) {
      throw new Error(`TMDB find returned no match for ${imdbId}`);
    }
    return String(hit.id);
  });
}
function fetchTmdbContext(_0, _1, _2, _3) {
  return __async(this, arguments, function* (rawId, mediaType, season, episode, settings = {}) {
    const apiKey = resolveTmdbApiKey(settings);
    if (!apiKey) {
      throw new Error("TMDB_API_KEY is not configured in Nuvio or plugin settings");
    }
    const normalizedType = normalizeMediaType(mediaType);
    let tmdbId = cleanExternalId(rawId);
    if (/^tt\d+$/i.test(tmdbId)) {
      tmdbId = yield resolveImdbToTmdbId(tmdbId, normalizedType, apiKey);
    }
    if (!/^\d+$/.test(tmdbId)) {
      throw new Error(`Unsupported media ID for TMDB lookup: ${rawId}`);
    }
    const detailsUrl = `https://api.themoviedb.org/3/${normalizedType}/${encodeURIComponent(
      tmdbId
    )}?api_key=${encodeURIComponent(apiKey)}&language=ru-RU`;
    const response = yield fetch(detailsUrl, {
      headers: { "User-Agent": DEFAULT_USER_AGENT }
    });
    if (!response.ok) {
      throw new Error(`TMDB HTTP ${response.status}`);
    }
    const detailsText = yield readResponseText(response, "utf-8");
    const dto = JSON.parse(detailsText);
    if (normalizedType === "movie") {
      return {
        mediaType: "movie",
        title: dto.title || dto.original_title || "",
        originalTitle: dto.original_title || "",
        year: parseYear(dto.release_date),
        runtimeMinutes: Number(dto.runtime) || 0
      };
    }
    let episodeRuntime = Array.isArray(dto.episode_run_time) && dto.episode_run_time.length > 0 ? Number(dto.episode_run_time[0]) || 0 : 0;
    if (season != null && episode != null) {
      try {
        const seasonUrl = `https://api.themoviedb.org/3/tv/${encodeURIComponent(
          tmdbId
        )}/season/${Number(season)}?api_key=${encodeURIComponent(apiKey)}&language=ru-RU`;
        const sResp = yield fetch(seasonUrl, {
          headers: { "User-Agent": DEFAULT_USER_AGENT }
        });
        if (sResp.ok) {
          const sData = JSON.parse(yield readResponseText(sResp, "utf-8"));
          const epObj = Array.isArray(sData.episodes) ? sData.episodes.find((ep) => Number(ep.episode_number) === Number(episode)) : null;
          if (epObj && Number(epObj.runtime) > 0) {
            episodeRuntime = Number(epObj.runtime);
          }
        }
      } catch (_) {
      }
    }
    return {
      mediaType: "tv",
      title: dto.name || dto.original_name || "",
      originalTitle: dto.original_name || "",
      year: parseYear(dto.first_air_date),
      runtimeMinutes: episodeRuntime
    };
  });
}

// src/vkvideo/index.js
var VK_ENDPOINT = "https://vk.com/al_video.php";
var VK_PLAY_HEADERS = {
  "User-Agent": DEFAULT_USER_AGENT,
  Referer: "https://vk.com/"
};
var MAX_SOURCES = 6;
function parseDurationString(raw) {
  const str = String(raw || "").trim();
  if (/^\d+$/.test(str)) {
    const num = parseInt(str, 10);
    return num > 0 ? num : 0;
  }
  const parts = str.split(":").map((p) => parseInt(p.trim(), 10));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}
function parseRussianDurationText(text) {
  let total = 0;
  const h = String(text || "").match(/(\d+)\s*(?:час|ч)/);
  if (h) total += parseInt(h[1], 10) * 3600;
  const m = String(text || "").match(/(\d+)\s*(?:мин|м)/);
  if (m) total += parseInt(m[1], 10) * 60;
  const s = String(text || "").match(/(\d+)\s*(?:сек|с)/);
  if (s) total += parseInt(s[1], 10);
  return total;
}
function postVk(params) {
  return __async(this, null, function* () {
    const body = Object.keys(params).map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`).join("&");
    try {
      const resp = yield fetch(VK_ENDPOINT, {
        method: "POST",
        headers: {
          "User-Agent": DEFAULT_USER_AGENT,
          Referer: VK_ENDPOINT,
          "X-Requested-With": "XMLHttpRequest",
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8"
        },
        body
      });
      if (!resp.ok) return null;
      const text = yield readResponseText(resp, "windows-1251");
      return JSON.parse(text);
    } catch (err) {
      console.error("[VK Video] Request error:", err && err.message ? err.message : err);
      return null;
    }
  });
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
      if (arr.length > 19 && typeof arr[19] === "number") {
        durationSec = arr[19];
      }
      if (durationSec === 0 && arr.length > 5 && arr[5] != null) {
        durationSec = parseDurationString(arr[5]);
      }
      if (durationSec === 0 && arr.length > 14 && arr[14] && typeof arr[14] === "object" && arr[14].duration) {
        durationSec = parseRussianDurationText(arr[14].duration);
      }
      let playlistId = null;
      if (arr.length > 20 && typeof arr[20] === "string") {
        const plMatch = arr[20].match(/[?&]pl=([^&\s]+)/);
        if (plMatch) playlistId = plMatch[1];
      }
      items.push({ oid, id, title, durationSeconds: durationSec, playlistId });
    }
  } catch (err) {
    console.error("[VK Video] parseSearchPayload error:", err && err.message ? err.message : err);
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
    const hlsUrl = typeof param.hls === "string" && param.hls ? param.hls : null;
    const directUrls = {};
    const qualities = ["2160", "1440", "1080", "720", "480", "360", "240"];
    for (let i = 0; i < qualities.length; i++) {
      const q = qualities[i];
      if (typeof param[`url${q}`] === "string" && param[`url${q}`]) {
        directUrls[q] = param[`url${q}`];
      }
    }
    let bestQuality = "SD";
    if (directUrls["2160"]) bestQuality = "4K";
    else if (directUrls["1440"]) bestQuality = "2K";
    else if (directUrls["1080"]) bestQuality = "1080p";
    else if (directUrls["720"]) bestQuality = "720p";
    else if (directUrls["480"]) bestQuality = "480p";
    else if (hlsUrl) bestQuality = "Auto (HLS)";
    const relatedVideos = [];
    const nextOther = opts.mvData && Array.isArray(opts.mvData.next_other_videos) ? opts.mvData.next_other_videos : [];
    for (let i = 0; i < nextOther.length; i++) {
      const obj = nextOther[i];
      if (!obj || typeof obj.vid !== "string") continue;
      const parts = obj.vid.split("_");
      if (parts.length !== 2) continue;
      const relTitle = cleanHtmlEntities(obj.title || "");
      if (!relTitle) continue;
      relatedVideos.push({
        oid: parts[0],
        id: parts[1],
        title: relTitle,
        durationSeconds: parseDurationString(obj.duration || ""),
        playlistId: null
      });
    }
    return { hlsUrl, directUrls, bestQuality, relatedVideos };
  } catch (err) {
    console.error("[VK Video] parsePlayerPayload error:", err && err.message ? err.message : err);
    return null;
  }
}
function searchVideos(query) {
  return __async(this, null, function* () {
    const root = yield postVk({ al: "1", act: "search_video", q: query });
    return root ? parseSearchPayload(root) : [];
  });
}
function resolveStream(oid, id) {
  return __async(this, null, function* () {
    const root = yield postVk({ al: "1", act: "show", video: `${oid}_${id}` });
    return root ? parsePlayerPayload(root) : null;
  });
}
function detectVkQuality(bestQuality, lowerTitle) {
  if (bestQuality && bestQuality !== "Auto (HLS)") return bestQuality;
  if (lowerTitle.includes("2160") || lowerTitle.includes("4k")) return "4K";
  if (lowerTitle.includes("1440") || lowerTitle.includes("2k")) return "2K";
  if (lowerTitle.includes("1080") || lowerTitle.includes("fhd")) return "1080p";
  if (lowerTitle.includes("720") || lowerTitle.includes("hd")) return "720p";
  if (lowerTitle.includes("480") || lowerTitle.includes("sd")) return "480p";
  return "1080p";
}
function pickStreamUrl(streamInfo) {
  if (!streamInfo) return null;
  return streamInfo.hlsUrl || streamInfo.directUrls["1080"] || streamInfo.directUrls["720"] || streamInfo.directUrls["480"] || null;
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
function resolveCandidates(candidates, mapFn) {
  return __async(this, null, function* () {
    const out = [];
    for (let i = 0; i < candidates.length; i++) {
      const item = candidates[i];
      const info = yield resolveStream(item.oid, item.id);
      const streamUrl = pickStreamUrl(info);
      if (!streamUrl) continue;
      out.push(mapFn(item, info, streamUrl));
    }
    return out;
  });
}
function findMovieStreams(ctx, maxHeight, strictYear) {
  return __async(this, null, function* () {
    const targetSec = ctx.runtimeMinutes * 60;
    const titleYears = getTitleYearTokens(ctx.title, ctx.originalTitle);
    const queries = buildMovieQueries(ctx.title, ctx.year, ctx.originalTitle, strictYear);
    const results = [];
    const seenUrls = /* @__PURE__ */ new Set();
    const seenKeys = /* @__PURE__ */ new Set();
    for (let qi = 0; qi < queries.length; qi++) {
      const raw = yield searchVideos(queries[qi]);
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
      const resolved = yield resolveCandidates(candidates, (item, info, streamUrl) => {
        const lower = item.title.toLowerCase();
        const quality = detectVkQuality(info.bestQuality, lower);
        const voiceover = detectVoiceover(lower);
        const score = calculateMovieScore(lower, ctx.year, quality, voiceover, maxHeight, "vk");
        return toNuvioStream(item, streamUrl, quality, voiceover, score);
      });
      appendUniqueStreams(results, seenUrls, resolved, MAX_SOURCES);
      if (shouldStopEarly(results)) break;
    }
    return results;
  });
}
function findAlbumEpisodes(ctx, seasonNum, episodeNum, targetSec, maxHeight, initialRaw) {
  return __async(this, null, function* () {
    const pool = initialRaw.slice();
    pool.push(...yield searchVideos(`${ctx.title} ${seasonNum} \u0441\u0435\u0437\u043E\u043D`));
    const relevant = [];
    const seenKeys = /* @__PURE__ */ new Set();
    for (let i = 0; i < pool.length; i++) {
      const item = pool[i];
      const key = `${item.oid}_${item.id}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      if (isTitleRelevant(item.title, ctx.title, ctx.originalTitle)) {
        relevant.push(item);
      }
    }
    const direct = relevant.filter((item) => {
      const lower = item.title.toLowerCase();
      return !hasStopWordsOrCam(lower) && isEpisodeMatch(lower, seasonNum, episodeNum) && isValidDuration(item.durationSeconds, targetSec, true, true);
    }).slice(0, 4);
    if (direct.length > 0) {
      return resolveCandidates(direct, (item, info, streamUrl) => {
        const lower = item.title.toLowerCase();
        const quality = detectVkQuality(info.bestQuality, lower);
        const voiceover = detectVoiceover(lower);
        const score = calculateEpisodeScore(lower, seasonNum, episodeNum, quality, voiceover, maxHeight, "vk");
        return toNuvioStream(item, streamUrl, quality, voiceover, score);
      });
    }
    const seeds = relevant.slice().sort((a, b) => (b.playlistId ? 1 : 0) - (a.playlistId ? 1 : 0)).slice(0, 3);
    const relatedPool = [];
    const seenRelated = /* @__PURE__ */ new Set();
    for (let i = 0; i < seeds.length; i++) {
      const info = yield resolveStream(seeds[i].oid, seeds[i].id);
      const rel = info && Array.isArray(info.relatedVideos) ? info.relatedVideos : [];
      for (let j = 0; j < rel.length; j++) {
        const item = rel[j];
        const key = `${item.oid}_${item.id}`;
        if (seenRelated.has(key)) continue;
        seenRelated.add(key);
        const lower = item.title.toLowerCase();
        if (!hasStopWordsOrCam(lower) && isTitleRelevant(item.title, ctx.title, ctx.originalTitle) && isEpisodeMatch(lower, seasonNum, episodeNum) && isValidDuration(item.durationSeconds, targetSec, true, true)) {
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
      const score = calculateEpisodeScore(lower, seasonNum, episodeNum, quality, voiceover, maxHeight, "vk");
      return toNuvioStream(item, streamUrl, quality, voiceover, score);
    });
  });
}
function findEpisodeStreams(ctx, seasonNum, episodeNum, maxHeight) {
  return __async(this, null, function* () {
    const targetSec = ctx.runtimeMinutes * 60;
    const queries = buildEpisodeQueries(ctx.title, seasonNum, episodeNum, ctx.originalTitle);
    const results = [];
    const seenUrls = /* @__PURE__ */ new Set();
    const seenKeys = /* @__PURE__ */ new Set();
    const rawPool = [];
    for (let qi = 0; qi < queries.length; qi++) {
      const raw = yield searchVideos(queries[qi]);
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
      const resolved = yield resolveCandidates(candidates, (item, info, streamUrl) => {
        const lower = item.title.toLowerCase();
        const quality = detectVkQuality(info.bestQuality, lower);
        const voiceover = detectVoiceover(lower);
        const score = calculateEpisodeScore(lower, seasonNum, episodeNum, quality, voiceover, maxHeight, "vk");
        return toNuvioStream(item, streamUrl, quality, voiceover, score);
      });
      appendUniqueStreams(results, seenUrls, resolved, MAX_SOURCES);
      if (shouldStopEarly(results)) break;
    }
    if (results.length === 0) {
      const fallback = yield findAlbumEpisodes(ctx, seasonNum, episodeNum, targetSec, maxHeight, rawPool);
      appendUniqueStreams(results, seenUrls, fallback, MAX_SOURCES);
    }
    return results;
  });
}
function getStreams(tmdbId, mediaType, season, episode) {
  return __async(this, null, function* () {
    try {
      const settings = getSettings();
      const maxHeight = getMaxSupportedHeight(settings);
      const strictYear = settings.strictYear !== false;
      const ctx = yield fetchTmdbContext(tmdbId, mediaType, season, episode, settings);
      if (!ctx.title) return [];
      const streams = ctx.mediaType === "tv" && season != null && episode != null ? yield findEpisodeStreams(ctx, Number(season), Number(episode), maxHeight) : yield findMovieStreams(ctx, maxHeight, strictYear);
      streams.sort((a, b) => b._score - a._score);
      return streams.map((_a) => {
        var _b = _a, { _score } = _b, clean = __objRest(_b, ["_score"]);
        return clean;
      });
    } catch (err) {
      console.error("[VK Video] getStreams error:", err && err.message ? err.message : err);
      return [];
    }
  });
}
module.exports = { getStreams, onSettings };
