import zlib from 'zlib';

// Precomputed CRC32 table for pure-JS PNG encoding (zero native dependencies)
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaToPng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // Bit depth
  ihdr[9] = 6; // Color type: RGBA
  ihdr[10] = 0; // Compression
  ihdr[11] = 0; // Filter
  ihdr[12] = 0; // Interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // Filter type 0 (None)
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 6 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

// 5x7 crisp bitmap font for 1-digit and 2-digit battery numbers
const FONT_5X7 = {
  '0': [
    '01110',
    '10001',
    '10011',
    '10101',
    '11001',
    '10001',
    '01110'
  ],
  '1': [
    '00100',
    '01100',
    '00100',
    '00100',
    '00100',
    '00100',
    '01110'
  ],
  '2': [
    '01110',
    '10001',
    '00001',
    '00110',
    '01000',
    '10000',
    '11111'
  ],
  '3': [
    '11110',
    '00001',
    '00001',
    '01110',
    '00001',
    '00001',
    '11110'
  ],
  '4': [
    '00010',
    '00110',
    '01010',
    '10010',
    '11111',
    '00010',
    '00010'
  ],
  '5': [
    '11111',
    '10000',
    '11110',
    '00001',
    '00001',
    '10001',
    '01110'
  ],
  '6': [
    '01110',
    '10000',
    '11110',
    '10001',
    '10001',
    '10001',
    '01110'
  ],
  '7': [
    '11111',
    '00001',
    '00010',
    '00100',
    '01000',
    '01000',
    '01000'
  ],
  '8': [
    '01110',
    '10001',
    '10001',
    '01110',
    '10001',
    '10001',
    '01110'
  ],
  '9': [
    '01110',
    '10001',
    '10001',
    '01111',
    '00001',
    '00010',
    '01100'
  ]
};

// Compact 3x5 / 4x5 glyphs for "100" so all 3 digits fit cleanly inside 16x16
const FONT_COMPACT_5 = {
  '1': [
    '010',
    '110',
    '010',
    '010',
    '111'
  ],
  '0': [
    '0110',
    '1001',
    '1001',
    '1001',
    '0110'
  ]
};

// Small lightning bolt bitmap (5x7) for 32x32 charging badge
const BOLT_5X7 = [
  '00110',
  '01100',
  '11111',
  '00110',
  '01100',
  '11000',
  '10000'
];

function getPalette(level, isCharging) {
  let bg;
  let fg;
  let border;

  if (level > 30) {
    // Green (>30%)
    bg = [22, 163, 74, 255];      // #16A34A
    fg = [255, 255, 255, 255];    // #FFFFFF
    border = [20, 83, 45, 255];   // #14532D
  } else if (level >= 16) {
    // Yellow (16-30%)
    bg = [250, 204, 21, 255];     // #FACC15
    fg = [15, 23, 42, 255];       // #0F172A
    border = [133, 77, 14, 255];  // #854D0E
  } else if (level >= 11) {
    // Orange (11-15%)
    bg = [234, 88, 12, 255];      // #EA580C
    fg = [255, 255, 255, 255];    // #FFFFFF
    border = [124, 45, 18, 255];  // #7C2D12
  } else {
    // Red (<=10%)
    bg = [220, 38, 38, 255];      // #DC2626
    fg = [255, 255, 255, 255];    // #FFFFFF
    border = [127, 29, 29, 255];  // #7F1D1D
  }

  if (isCharging) {
    // Electric-cyan charging border accent
    border = [56, 189, 248, 255]; // #38BDF8
  }

  return { bg, fg, border, bolt: [254, 240, 138, 255] }; // #FEF08A gold lightning
}

function setPixel(rgba, size, x, y, color) {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const idx = (y * size + x) * 4;
  rgba[idx] = color[0];
  rgba[idx + 1] = color[1];
  rgba[idx + 2] = color[2];
  rgba[idx + 3] = color[3];
}

function drawRoundedBadge(rgba, size, bg, border, borderWidth) {
  const r = size >= 32 ? 5 : 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Corner cut check for rounded rectangle
      let dx = 0;
      let dy = 0;
      if (x < r && y < r) { dx = r - x; dy = r - y; }
      else if (x >= size - r && y < r) { dx = x - (size - 1 - r); dy = r - y; }
      else if (x < r && y >= size - r) { dx = r - x; dy = y - (size - 1 - r); }
      else if (x >= size - r && y >= size - r) { dx = x - (size - 1 - r); dy = y - (size - 1 - r); }

      if (dx > 0 && dy > 0 && (dx * dx + dy * dy) > (r * r + 1)) {
        continue; // Transparent corner
      }

      const isBorder =
        x < borderWidth ||
        y < borderWidth ||
        x >= size - borderWidth ||
        y >= size - borderWidth ||
        (dx > 0 && dy > 0 && (dx * dx + dy * dy) >= ((r - borderWidth) * (r - borderWidth) + 1));

      setPixel(rgba, size, x, y, isBorder ? border : bg);
    }
  }
}

function drawGlyph(rgba, size, glyph, startX, startY, scale, color) {
  for (let row = 0; row < glyph.length; row++) {
    const line = glyph[row];
    for (let col = 0; col < line.length; col++) {
      if (line[col] === '1') {
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            setPixel(rgba, size, startX + col * scale + sx, startY + row * scale + sy, color);
          }
        }
      }
    }
  }
}

/**
 * Renders a crisp color-coded battery level badge PNG buffer (16x16 or 32x32).
 * @param {number} rawLevel Battery percentage 0..100
 * @param {boolean} isCharging Whether device is currently charging
 * @param {number} size Square icon size (16 or 32)
 * @returns {Buffer} Valid RGBA PNG buffer
 */
export function renderBatteryPngBuffer(rawLevel, isCharging = false, size = 32) {
  const level = Math.max(0, Math.min(100, Math.round(Number(rawLevel) || 0)));
  const s = size >= 24 ? 32 : 16;
  const scale = s === 32 ? 2 : 1;
  const rgba = Buffer.alloc(s * s * 4, 0);
  const palette = getPalette(level, !!isCharging);

  drawRoundedBadge(rgba, s, palette.bg, palette.border, scale);

  const text = String(level);

  if (text.length === 3) {
    // "100" using compact 3x5 / 4x5 glyphs
    const glyphs = [FONT_COMPACT_5['1'], FONT_COMPACT_5['0'], FONT_COMPACT_5['0']];
    const gap = 1 * scale;
    const totalW = (3 + 4 + 4) * scale + gap * 2;
    const glyphH = 5 * scale;
    let curX = Math.floor((s - totalW) / 2);
    const startY = Math.floor((s - glyphH) / 2) + (isCharging && s === 32 ? 2 : 0);

    for (let i = 0; i < glyphs.length; i++) {
      drawGlyph(rgba, s, glyphs[i], curX, startY, scale, palette.fg);
      curX += glyphs[i][0].length * scale + gap;
    }
  } else {
    // 1-digit or 2-digit using crisp 5x7 glyphs
    const glyphs = text.split('').map((ch) => FONT_5X7[ch] || FONT_5X7['0']);
    const gap = 1 * scale;
    const totalW = glyphs.length * 5 * scale + (glyphs.length - 1) * gap;
    const glyphH = 7 * scale;
    let curX = Math.floor((s - totalW) / 2);
    const startY = Math.floor((s - glyphH) / 2) + (isCharging && s === 32 ? 2 : 0);

    for (let i = 0; i < glyphs.length; i++) {
      drawGlyph(rgba, s, glyphs[i], curX, startY, scale, palette.fg);
      curX += 5 * scale + gap;
    }
  }

  // Charging indicator: gold lightning bolt (32x32) or crisp top accent bar + corner bolt (16x16)
  if (isCharging) {
    if (s === 32) {
      // Dark pill behind lightning bolt in top-right corner for maximum contrast
      for (let by = 2; by <= 10; by++) {
        for (let bx = 23; bx <= 29; bx++) {
          setPixel(rgba, s, bx, by, [15, 23, 42, 230]);
        }
      }
      drawGlyph(rgba, s, BOLT_5X7, 24, 3, 1, palette.bolt);
    } else {
      // Crisp 16x16 top charging bar + corner gold spark
      for (let x = 3; x <= 12; x++) {
        setPixel(rgba, s, x, 1, [56, 189, 248, 255]);
      }
      setPixel(rgba, s, 13, 2, palette.bolt);
      setPixel(rgba, s, 12, 3, palette.bolt);
      setPixel(rgba, s, 13, 3, palette.bolt);
      setPixel(rgba, s, 12, 4, palette.bolt);
    }
  }

  return encodeRgbaToPng(s, s, rgba);
}

/**
 * Builds a DPI-aware Electron nativeImage with 1x (16x16) and 2x (32x32) representations.
 */
export function createBatteryTrayImage(nativeImage, level, isCharging = false) {
  const png16 = renderBatteryPngBuffer(level, isCharging, 16);
  const png32 = renderBatteryPngBuffer(level, isCharging, 32);

  const img = nativeImage.createEmpty();
  img.addRepresentation({ scaleFactor: 1.0, width: 16, height: 16, buffer: png16 });
  img.addRepresentation({ scaleFactor: 2.0, width: 32, height: 32, buffer: png32 });
  return img;
}
