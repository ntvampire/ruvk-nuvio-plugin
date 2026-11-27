// Чисто JS декодеры UTF-8 и Windows-1251 + HTML entities для QuickJS

const CP1251_EXT = [
  0x0402, 0x0403, 0x201A, 0x0453, 0x201E, 0x2026, 0x2020, 0x2021,
  0x20AC, 0x2030, 0x0409, 0x2039, 0x040A, 0x040C, 0x040B, 0x040F,
  0x0452, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014,
  0x0098, 0x2122, 0x0459, 0x203A, 0x045A, 0x045C, 0x045B, 0x045F,
  0x00A0, 0x040E, 0x045E, 0x0408, 0x00A4, 0x0490, 0x00A6, 0x00A7,
  0x0401, 0x00A9, 0x0404, 0x00AB, 0x00AC, 0x00AD, 0x00AE, 0x0407,
  0x00B0, 0x00B1, 0x0406, 0x0456, 0x0491, 0x00B5, 0x00B6, 0x00B7,
  0x0451, 0x2116, 0x0454, 0x00BB, 0x0458, 0x0405, 0x0455, 0x0457
];

export function decodeWin1251(bytes) {
  const chunks = [];
  let current = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    let code;
    if (b < 0x80) {
      code = b;
    } else if (b >= 0xC0) {
      code = 0x0410 + (b - 0xC0);
    } else {
      code = CP1251_EXT[b - 0x80];
    }
    current += String.fromCharCode(code);
    if (current.length >= 4096) {
      chunks.push(current);
      current = '';
    }
  }
  if (current) chunks.push(current);
  return chunks.join('');
}

export function isValidUtf8(bytes) {
  let i = 0;
  let hasMultibyte = false;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 0x80) {
      i++;
      continue;
    }
    hasMultibyte = true;
    if ((b & 0xE0) === 0xC0) {
      if (i + 1 >= bytes.length || (bytes[i + 1] & 0xC0) !== 0x80 || b < 0xC2) return false;
      i += 2;
    } else if ((b & 0xF0) === 0xE0) {
      if (
        i + 2 >= bytes.length ||
        (bytes[i + 1] & 0xC0) !== 0x80 ||
        (bytes[i + 2] & 0xC0) !== 0x80
      ) {
        return false;
      }
      i += 3;
    } else if ((b & 0xF8) === 0xF0) {
      if (
        i + 3 >= bytes.length ||
        (bytes[i + 1] & 0xC0) !== 0x80 ||
        (bytes[i + 2] & 0xC0) !== 0x80 ||
        (bytes[i + 3] & 0xC0) !== 0x80 ||
        b > 0xF4
      ) {
        return false;
      }
      i += 4;
    } else {
      return false;
    }
  }
  return hasMultibyte;
}

export function decodeUtf8(bytes) {
  const chunks = [];
  let current = '';
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 0x80) {
      current += String.fromCharCode(b);
      i++;
    } else if ((b & 0xE0) === 0xC0 && i + 1 < bytes.length) {
      const cp = ((b & 0x1F) << 6) | (bytes[i + 1] & 0x3F);
      current += String.fromCharCode(cp);
      i += 2;
    } else if ((b & 0xF0) === 0xE0 && i + 2 < bytes.length) {
      const cp = ((b & 0x0F) << 12) | ((bytes[i + 1] & 0x3F) << 6) | (bytes[i + 2] & 0x3F);
      current += String.fromCharCode(cp);
      i += 3;
    } else if ((b & 0xF8) === 0xF0 && i + 3 < bytes.length) {
      let cp =
        ((b & 0x07) << 18) |
        ((bytes[i + 1] & 0x3F) << 12) |
        ((bytes[i + 2] & 0x3F) << 6) |
        (bytes[i + 3] & 0x3F);
      cp -= 0x10000;
      current += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
      i += 4;
    } else {
      current += '\uFFFD';
      i++;
    }
    if (current.length >= 4096) {
      chunks.push(current);
      current = '';
    }
  }
  if (current) chunks.push(current);
  return chunks.join('');
}

export async function readResponseText(response, fallbackEncoding = 'utf-8') {
  const contentType =
    response.headers && typeof response.headers.get === 'function'
      ? (response.headers.get('content-type') || '').toLowerCase()
      : '';

  if (typeof response.arrayBuffer === 'function') {
    const buffer = await response.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    // В NuvioDesktop RawHttpResponse.bodyBytes по умолчанию содержит UTF-8 байты уже декодированного String,
    // даже если Content-Type указывает windows-1251. Поэтому сначала проверяем валидный UTF-8.
    if (isValidUtf8(bytes)) {
      return decodeUtf8(bytes);
    }
    if (contentType.includes('1251') || fallbackEncoding === 'windows-1251') {
      return decodeWin1251(bytes);
    }
    return decodeUtf8(bytes);
  }

  return await response.text();
}

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  laquo: '«',
  raquo: '»',
  mdash: '—',
  ndash: '–',
  hellip: '…'
};

export function cleanHtmlEntities(text) {
  if (!text) return '';
  return String(text)
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCharCode(code) : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : _;
    })
    .replace(/&([a-z]+);/gi, (full, name) => {
      const key = name.toLowerCase();
      return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, key) ? NAMED_ENTITIES[key] : full;
    })
    .trim();
}
