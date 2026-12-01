/**
 * jacred - Nuvio provider (Ru-VK-Tube)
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

// src/shared/matcher.js
var CAM_REGEX = /\b(TS|TELESYNC|CAMRIP|CAM|HDCAM|TC|TELECINE|LINE)\b|экранк|экран|чистый звук|звук с ts|звук ts/i;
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

// src/shared/settings.js
function getSettings() {
  if (typeof globalThis !== "undefined" && globalThis.SCRAPER_SETTINGS) {
    return globalThis.SCRAPER_SETTINGS;
  }
  return {};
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

// src/jacred/index.js
var JACRED_PRESETS = [
  { label: "\u0410\u0432\u0442\u043E (\u043F\u0435\u0440\u0435\u0431\u043E\u0440 \u0438\u0437\u0432\u0435\u0441\u0442\u043D\u044B\u0445 \u0441\u0435\u0440\u0432\u0435\u0440\u043E\u0432)", value: "auto" },
  { label: "jr.maxvol.pro (\u043E\u0441\u043D\u043E\u0432\u043D\u043E\u0439)", value: "https://jr.maxvol.pro" },
  { label: "jacred.ru", value: "https://jacred.ru" },
  { label: "jacred.viewbox.dev", value: "https://jacred.viewbox.dev" },
  { label: "jacred.xyz", value: "https://jacred.xyz" },
  { label: "jac.red", value: "https://jac.red" },
  { label: "\u0421\u0432\u043E\u0439 URL (\u0438\u0437 \u043F\u043E\u043B\u044F \u043D\u0438\u0436\u0435)", value: "custom" }
];
var DEFAULT_SERVERS = [
  "https://jr.maxvol.pro",
  "https://jacred.ru",
  "https://jacred.viewbox.dev",
  "https://jacred.xyz",
  "https://jac.red"
];
var RU_BY_TRACKERS = /* @__PURE__ */ new Set([
  "rutracker",
  "rutor",
  "kinozal",
  "nnmclub",
  "megapeer",
  "bitru",
  "selezen",
  "korsars",
  "torrentby",
  "torrentsby",
  "baibako",
  "lostfilm",
  "anidub",
  "animelayer",
  "rustorka",
  "tfile",
  "riperam",
  "tapochek",
  "trurutor",
  "bluebird",
  "hdreactor"
]);
var MAX_RESULTS = 20;
function normalizeBaseUrl(raw) {
  let s = String(raw || "").trim();
  if (!s) return "";
  if (!/^https?:\/\//i.test(s)) {
    s = `https://${s}`;
  }
  return s.replace(/\/+$/, "");
}
function resolveCandidateServers(settings) {
  const customUrl = normalizeBaseUrl(settings.customServerUrl);
  const preset = String(settings.serverPreset || "auto").trim();
  if (preset === "custom") {
    return customUrl ? [customUrl] : DEFAULT_SERVERS.slice();
  }
  if (preset !== "auto") {
    const selected = normalizeBaseUrl(preset);
    const ordered = [];
    if (customUrl) ordered.push(customUrl);
    if (selected && !ordered.includes(selected)) ordered.push(selected);
    for (let i = 0; i < DEFAULT_SERVERS.length; i++) {
      if (!ordered.includes(DEFAULT_SERVERS[i])) ordered.push(DEFAULT_SERVERS[i]);
    }
    return ordered;
  }
  const list = [];
  if (customUrl) list.push(customUrl);
  for (let i = 0; i < DEFAULT_SERVERS.length; i++) {
    if (!list.includes(DEFAULT_SERVERS[i])) list.push(DEFAULT_SERVERS[i]);
  }
  return list;
}
function base32ToHex(base32) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = String(base32 || "").toUpperCase().replace(/=+$/, "");
  let bits = 0;
  let value = 0;
  let hex = "";
  for (let i = 0; i < clean.length; i++) {
    const idx = alphabet.indexOf(clean[i]);
    if (idx < 0) return null;
    value = value << 5 | idx;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      hex += (value >> bits & 255).toString(16).padStart(2, "0");
    }
  }
  return hex.length === 40 ? hex : null;
}
function extractInfoHash(magnet) {
  const m = String(magnet || "").match(/btih:([a-fA-F0-9]{40}|[A-Za-z2-7]{32})/i);
  if (!m) return null;
  const raw = m[1];
  if (/^[a-fA-F0-9]{40}$/.test(raw)) return raw.toLowerCase();
  return base32ToHex(raw);
}
var FALLBACK_RETRACKERS = [
  "http://retracker.local/announce",
  "udp://tracker.opentrackr.org:1337/announce"
];
var MAX_MAGNET_TRACKERS = 25;
function extractMagnetTrackers(magnet) {
  const raw = String(magnet || "");
  const qIdx = raw.indexOf("?");
  if (qIdx < 0) return [];
  const params = raw.slice(qIdx + 1).split("&");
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
  const raw = String(baseMagnet || "");
  const qIdx = raw.indexOf("?");
  const keptParams = [];
  let hasXt = false;
  if (qIdx >= 0) {
    const params = raw.slice(qIdx + 1).split("&");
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
  return `magnet:?${keptParams.join("&")}`;
}
function formatMergedTrackerLabel(trackerNames) {
  if (!Array.isArray(trackerNames) || trackerNames.length === 0) return "";
  if (trackerNames.length <= 3) return trackerNames.join(", ");
  return `${trackerNames.slice(0, 2).join(", ")} +${trackerNames.length - 2}`;
}
function formatQualityLabel(rawQuality, title = "") {
  const q = Number(rawQuality) || 0;
  if (q >= 2160) return "4K";
  if (q >= 1440) return "2K";
  if (q >= 1080) return "1080p";
  if (q >= 720) return "720p";
  const lower = String(title || "").toLowerCase();
  if (/\b(2160p?|4k|uhd)\b/i.test(lower)) return "4K";
  if (/\b(1440p?|2k)\b/i.test(lower)) return "2K";
  if (/\b1080[pi]?\b/i.test(lower)) return "1080p";
  if (/\b720[pi]?\b/i.test(lower)) return "720p";
  if (q >= 480) return "480p";
  if (q > 0) return `${q}p`;
  return "SD";
}
function getMaxHeight(settings) {
  const pref = String(settings.maxQuality || "4k").toLowerCase();
  if (pref === "720") return 720;
  if (pref === "1080") return 1080;
  return 2160;
}
function queryJacRedServer(baseUrl, query, typeParam, year) {
  return __async(this, null, function* () {
    let url = `${baseUrl}/api/v1.0/torrents?search=${encodeURIComponent(query)}`;
    if (typeParam) url += `&type=${encodeURIComponent(typeParam)}`;
    if (year > 0) url += `&year=${year}`;
    try {
      const resp = yield fetch(url, {
        headers: {
          "User-Agent": DEFAULT_USER_AGENT,
          Accept: "application/json"
        }
      });
      if (!resp.ok) return null;
      const text = yield readResponseText(resp, "utf-8");
      if (!text || text.trim()[0] !== "[") return null;
      const parsed = JSON.parse(text);
      return Array.isArray(parsed) ? parsed : null;
    } catch (err) {
      console.error("[JacRed] Request failed:", baseUrl, err && err.message ? err.message : err);
      return null;
    }
  });
}
function fetchFromMirrors(servers, query, typeParam, year) {
  return __async(this, null, function* () {
    for (let i = 0; i < servers.length; i++) {
      const data = yield queryJacRedServer(servers[i], query, typeParam, year);
      if (data !== null) {
        return { server: servers[i], items: data };
      }
    }
    return { server: null, items: [] };
  });
}
function matchesYear(item, targetYear, isSeries, strictYear, titleYears, allowAdjacentYear = false) {
  if (!targetYear || targetYear <= 0) return true;
  const rel = Number(item.relased) || 0;
  if (isSeries) {
    return rel <= 0 ? true : rel >= targetYear - 1;
  }
  if (rel > 0) {
    return strictYear && !allowAdjacentYear ? rel === targetYear : Math.abs(rel - targetYear) <= 1;
  }
  const exact = isMovieYearMatch(
    item.title || "",
    targetYear,
    strictYear && !allowAdjacentYear,
    titleYears,
    item.originalname || ""
  );
  if (exact || !allowAdjacentYear) return exact;
  return isMovieYearMatch(item.title || "", targetYear - 1, true, titleYears, item.originalname || "") || isMovieYearMatch(item.title || "", targetYear + 1, true, titleYears, item.originalname || "");
}
function matchesMediaKind(item, isSeries) {
  const types = Array.isArray(item.types) ? item.types.map((t) => String(t).toLowerCase()) : [];
  const hasSeasons = Array.isArray(item.seasons) && item.seasons.length > 0;
  const lowerTitle = String(item.title || "").toLowerCase();
  if (isSeries) {
    if (types.length === 0) return true;
    return types.some((t) => t === "serial" || t === "tvshow" || t === "docuserial" || t === "anime");
  }
  if (hasSeasons) return false;
  if (/\(\s*\d+\s*из\s*\d+\s*\)|\bсезон\b|\bсерии\b|\bs\d{1,2}e\d{1,2}\b/i.test(lowerTitle)) {
    return false;
  }
  if (types.length > 0 && types.every((t) => t === "serial" || t === "tvshow" || t === "docuserial")) {
    return false;
  }
  return true;
}
function matchesItemTitle(item, ctx) {
  const titleMatched = isTitleRelevant(item.title, ctx.title, ctx.originalTitle) || item.name && isTitleRelevant(item.name, ctx.title, ctx.originalTitle) || item.originalname && isTitleRelevant(item.originalname, ctx.title, ctx.originalTitle);
  if (!titleMatched) return false;
  const origClean = String(ctx.originalTitle || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").trim();
  if (origClean && /[a-z]{3,}/.test(origClean)) {
    const headerPart = String(item.title || "").split(/[\[(]/)[0];
    const segments = headerPart.split("/").map((s) => s.trim()).filter(Boolean);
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
  const lower = String(item.title || "").toLowerCase();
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
  const base = String(item.title || item.name || "Torrent").trim();
  const tags = [];
  const vt = String(item.videotype || "").toLowerCase();
  if (vt && vt !== "sdr") tags.push(vt.toUpperCase());
  if (Array.isArray(item.voices) && item.voices.length > 0) {
    tags.push(item.voices.slice(0, 2).join(", "));
  }
  if (seasonNum > 0 && !isSingleEpisode) {
    tags.push(`\u0421\u0435\u0437\u043E\u043D ${seasonNum} (\u043F\u0430\u043A\u0435\u0442)`);
  }
  if (tags.length === 0) return base;
  const suffix = tags.join(" | ");
  if (base.toLowerCase().includes(suffix.toLowerCase())) return base;
  return `${base} [${suffix}]`;
}
function scoreTorrent(item, qualityLabel, maxHeight, isSingleEpisode) {
  let score = 0;
  if (isSingleEpisode) score += 2e3;
  const h = qualityToHeight(qualityLabel);
  if (h <= maxHeight) {
    score += h;
  } else {
    score += maxHeight - 500;
  }
  const vt = String(item.videotype || "").toLowerCase();
  if (vt === "hdr" || vt === "dolby vision") score += 15;
  const voices = Array.isArray(item.voices) ? item.voices : [];
  if (voices.length > 0) score += 25;
  const sid = Math.max(0, Number(item.sid) || 0);
  score += Math.min(80, Math.floor(Math.log2(sid + 1) * 12));
  const tracker = String(item.tracker || "").toLowerCase();
  if (tracker === "rutracker" || tracker === "rutor") score += 8;
  return score;
}
function collectTorrents(rawItems, ctx, settings, seasonNum, episodeNum, allowAdjacentYear) {
  const onlyRuBy = settings.onlyRuByTrackers !== false;
  const strictYear = settings.strictYear !== false;
  const titleYears = getTitleYearTokens(ctx.title, ctx.originalTitle);
  const maxHeight = getMaxHeight(settings);
  const isSeries = ctx.mediaType === "tv";
  const byHash = /* @__PURE__ */ new Map();
  for (let i = 0; i < rawItems.length; i++) {
    const item = rawItems[i];
    if (!item || !item.magnet) continue;
    const tracker = String(item.tracker || "").toLowerCase().trim();
    if (onlyRuBy && !RU_BY_TRACKERS.has(tracker)) continue;
    const infoHash = extractInfoHash(item.magnet);
    if (!infoHash) continue;
    if (!matchesMediaKind(item, isSeries)) continue;
    const lowerTitle = String(item.title || "").toLowerCase();
    if (CAM_REGEX.test(lowerTitle)) continue;
    if (!matchesYear(item, ctx.year, isSeries, strictYear, titleYears, allowAdjacentYear)) continue;
    if (!matchesItemTitle(item, ctx)) continue;
    if (isSeries && !matchesSeriesSeason(item, seasonNum)) continue;
    const qualityLabel = formatQualityLabel(item.quality, item.title);
    if (qualityToHeight(qualityLabel) > maxHeight) continue;
    const isSingleEpisode = isSeries && seasonNum > 0 && episodeNum > 0 && isEpisodeMatch(lowerTitle, seasonNum, episodeNum);
    const seeders = Math.max(0, Number(item.sid) || 0);
    const peers = Math.max(0, Number(item.pir) || 0);
    const sizeName = item.sizeName ? String(item.sizeName).trim() : "";
    const displayTitle = buildDisplayTitle(item, qualityLabel, isSingleEpisode, isSeries ? seasonNum : 0);
    const score = scoreTorrent(item, qualityLabel, maxHeight, isSingleEpisode);
    const itemTrackers = extractMagnetTrackers(item.magnet);
    const existing = byHash.get(infoHash);
    if (!existing) {
      const trackerTrackers = new Set(itemTrackers);
      const trackerSeedMap = /* @__PURE__ */ new Map();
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
    const sortedTrackerNames = Array.from(group.trackerSeedMap.entries()).sort((a, b) => b[1] - a[1]).map((entry) => entry[0]);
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
      size: metaParts.join(" \u2022 "),
      language: "ru",
      type: "torrent",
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
  const pickedHashes = /* @__PURE__ */ new Set();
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
  const hdExactCount = mapped.filter((x) => qualityToHeight(x.quality) >= 720 && x.seeders > 0).length;
  if (hdExactCount < 3 && ctx.mediaType === "movie" && ctx.year > 0) {
    const adjacentMapped = collectTorrents(rawItems, ctx, settings, seasonNum, episodeNum, true);
    const hdAdjCount = adjacentMapped.filter((x) => qualityToHeight(x.quality) >= 720 && x.seeders > 0).length;
    if (hdAdjCount > hdExactCount) {
      mapped = adjacentMapped;
    }
  }
  const withSeeders = mapped.filter((x) => x.seeders > 0);
  const seededPool = withSeeders.length > 0 ? withSeeders : mapped;
  const hdPool = seededPool.filter((x) => qualityToHeight(x.quality) >= 720);
  const finalPool = hdPool.length > 0 ? hdPool : seededPool;
  finalPool.sort((a, b) => b._score - a._score);
  const balanced = selectBalancedTorrents(finalPool, MAX_RESULTS);
  return balanced.map((_a) => {
    var _b = _a, { _score } = _b, clean = __objRest(_b, ["_score"]);
    return clean;
  });
}
function getStreams(tmdbId, mediaType, season, episode) {
  return __async(this, null, function* () {
    try {
      const settings = getSettings();
      const ctx = yield fetchTmdbContext(tmdbId, mediaType, season, episode, settings);
      if (!ctx.title) return [];
      const servers = resolveCandidateServers(settings);
      const isSeries = ctx.mediaType === "tv";
      const typeParam = isSeries ? "serial" : "";
      const seasonNum = season != null ? Number(season) : 0;
      const episodeNum = episode != null ? Number(episode) : 0;
      let res = yield fetchFromMirrors(servers, ctx.title, typeParam, 0);
      let streams = filterAndMapTorrents(res.items, ctx, settings, seasonNum, episodeNum);
      if (streams.length === 0 && ctx.originalTitle && ctx.originalTitle !== ctx.title) {
        res = yield fetchFromMirrors(servers, ctx.originalTitle, typeParam, 0);
        streams = filterAndMapTorrents(res.items, ctx, settings, seasonNum, episodeNum);
      }
      return streams;
    } catch (err) {
      console.error("[JacRed] getStreams error:", err && err.message ? err.message : err);
      return [];
    }
  });
}
function onSettings() {
  return __async(this, null, function* () {
    return [
      { type: "header", label: "\u0421\u0435\u0440\u0432\u0435\u0440 JacRed" },
      {
        type: "select",
        key: "serverPreset",
        label: "\u041F\u0443\u0431\u043B\u0438\u0447\u043D\u044B\u0439 \u0441\u0435\u0440\u0432\u0435\u0440",
        options: JACRED_PRESETS,
        defaultValue: "auto"
      },
      {
        type: "text",
        key: "customServerUrl",
        label: "\u0421\u0432\u043E\u0439 \u0430\u0434\u0440\u0435\u0441 \u0441\u0435\u0440\u0432\u0435\u0440\u0430 JacRed (\u043D\u0435\u043E\u0431\u044F\u0437\u0430\u0442\u0435\u043B\u044C\u043D\u043E)",
        placeholder: "https://jr.maxvol.pro",
        description: "\u0415\u0441\u043B\u0438 \u0437\u0430\u043F\u043E\u043B\u043D\u0435\u043D\u043E, \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442\u0441\u044F \u043F\u0440\u0438\u043E\u0440\u0438\u0442\u0435\u0442\u043D\u0435\u0435 \u043F\u0440\u0435\u0434\u0443\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u043D\u044B\u0445 \u0437\u0435\u0440\u043A\u0430\u043B."
      },
      { type: "header", label: "\u0424\u0438\u043B\u044C\u0442\u0440\u044B \u0440\u0430\u0437\u0434\u0430\u0447" },
      {
        type: "toggle",
        key: "strictYear",
        label: "\u0421\u0442\u0440\u043E\u0433\u0438\u0439 \u0444\u0438\u043B\u044C\u0442\u0440 \u043F\u043E \u0433\u043E\u0434\u0443 (\u0434\u043B\u044F \u0444\u0438\u043B\u044C\u043C\u043E\u0432)",
        defaultValue: true
      },
      {
        type: "toggle",
        key: "onlyRuByTrackers",
        label: "\u0422\u043E\u043B\u044C\u043A\u043E \u0440\u043E\u0441\u0441\u0438\u0439\u0441\u043A\u0438\u0435 \u0438 \u0431\u0435\u043B\u043E\u0440\u0443\u0441\u0441\u043A\u0438\u0435 \u0442\u0440\u0435\u043A\u0435\u0440\u044B",
        defaultValue: true
      },
      {
        type: "select",
        key: "maxQuality",
        label: "\u041C\u0430\u043A\u0441\u0438\u043C\u0430\u043B\u044C\u043D\u043E\u0435 \u043A\u0430\u0447\u0435\u0441\u0442\u0432\u043E",
        options: [
          { label: "\u0414\u043E 4K (2160p)", value: "4k" },
          { label: "\u0414\u043E 1080p", value: "1080" },
          { label: "\u0414\u043E 720p", value: "720" }
        ],
        defaultValue: "4k"
      },
      { type: "header", label: "TMDB" },
      {
        type: "text",
        key: "tmdbApiKey",
        label: "\u0421\u0432\u043E\u0439 TMDB API Key (\u043D\u0435\u043E\u0431\u044F\u0437\u0430\u0442\u0435\u043B\u044C\u043D\u043E)",
        placeholder: "\u041E\u0441\u0442\u0430\u0432\u044C\u0442\u0435 \u043F\u0443\u0441\u0442\u044B\u043C, \u0447\u0442\u043E\u0431\u044B \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u044C \u043A\u043B\u044E\u0447 Nuvio",
        isPassword: true
      }
    ];
  });
}
module.exports = { getStreams, onSettings };
