const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// CRC32 implementation for valid PNG generation
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    if (c & 1) {
      c = 0xedb88320 ^ (c >>> 1);
    } else {
      c = c >>> 1;
    }
  }
  crcTable[n] = c;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createChunk(type, data) {
  const len = data.length;
  const chunk = Buffer.alloc(4 + 4 + len + 4);
  chunk.writeUInt32BE(len, 0);
  chunk.write(type, 4, 4, 'ascii');
  data.copy(chunk, 8);
  const typeAndData = chunk.subarray(4, 8 + len);
  chunk.writeUInt32BE(crc32(typeAndData), 8 + len);
  return chunk;
}

function createPNG(width, height, rgbaBuffer) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  // IHDR
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8 bits per channel
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const ihdrChunk = createChunk('IHDR', ihdr);

  // Scanlines with filter byte 0
  const scanlines = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowOffset = y * (1 + width * 4);
    scanlines[rowOffset] = 0; // None filter
    rgbaBuffer.copy(scanlines, rowOffset + 1, y * width * 4, (y + 1) * width * 4);
  }

  // IDAT
  const compressed = zlib.deflateSync(scanlines);
  const idatChunk = createChunk('IDAT', compressed);

  // IEND
  const iendChunk = createChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

// Draw a crisp Spotify Shield into RGBA buffer
function drawShield(size) {
  const buffer = Buffer.alloc(size * size * 4, 0);

  function setPixel(x, y, r, g, b, a) {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    const idx = (Math.floor(y) * size + Math.floor(x)) * 4;
    const bgA = buffer[idx + 3] / 255;
    const fgA = a / 255;
    const outA = fgA + bgA * (1 - fgA);

    if (outA > 0) {
      buffer[idx] = Math.round((r * fgA + buffer[idx] * bgA * (1 - fgA)) / outA);
      buffer[idx + 1] = Math.round((g * fgA + buffer[idx + 1] * bgA * (1 - fgA)) / outA);
      buffer[idx + 2] = Math.round((b * fgA + buffer[idx + 2] * bgA * (1 - fgA)) / outA);
      buffer[idx + 3] = Math.round(outA * 255);
    }
  }

  const cx = size / 2;
  const cy = size / 2;

  // Draw circular dark base
  const radius = size * 0.46;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist <= radius) {
        const edge = Math.min(1, Math.max(0, radius - dist + 0.5));
        setPixel(x, y, 16, 18, 22, Math.round(255 * edge));
      }
    }
  }

  // Check if a point is inside shield
  function inShield(px, py) {
    const nx = (px - cx) / (size * 0.75); // -0.5 to 0.5
    const ny = (py - cy + size * 0.05) / (size * 0.75); // ~ -0.5 to 0.5
    if (ny < -0.42) return false;
    if (Math.abs(nx) > 0.42) return false;
    if (ny > 0.45) return false;
    // Lower curve
    if (ny > 0) {
      const allowedX = 0.42 * (1 - Math.pow(ny / 0.45, 1.8));
      return Math.abs(nx) <= allowedX;
    }
    // Top roof
    const roofY = -0.42 + Math.abs(nx) * 0.2;
    return ny >= roofY;
  }

  // Fill shield body
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (inShield(x, y)) {
        setPixel(x, y, 22, 24, 28, 255);
      }
    }
  }

  // Draw Shield Border in Green
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (inShield(x, y)) {
        // If near edge
        let nearEdge = false;
        const borderW = Math.max(1, Math.round(size * 0.06));
        for (let dy = -borderW; dy <= borderW; dy++) {
          for (let dx = -borderW; dx <= borderW; dx++) {
            if (!inShield(x + dx, y + dy)) {
              nearEdge = true;
              break;
            }
          }
          if (nearEdge) break;
        }
        if (nearEdge) {
          setPixel(x, y, 29, 185, 84, 255); // Spotify green #1DB954
        }
      }
    }
  }

  // Draw soundwave arcs
  const waveArcs = [
    { cyRatio: 0.46, rRatio: 0.26, strokeW: Math.max(1, Math.round(size * 0.07)) },
    { cyRatio: 0.56, rRatio: 0.21, strokeW: Math.max(1, Math.round(size * 0.06)) },
    { cyRatio: 0.66, rRatio: 0.16, strokeW: Math.max(1, Math.round(size * 0.05)) }
  ];

  waveArcs.forEach((arc) => {
    const waveCy = size * arc.cyRatio;
    const waveR = size * arc.rRatio;
    const halfW = waveR * 0.85;

    for (let x = cx - halfW; x <= cx + halfW; x += 0.5) {
      const relX = (x - cx) / waveR;
      const waveY = waveCy - Math.sqrt(Math.max(0, 1 - relX * relX)) * (waveR * 0.45) + (waveR * 0.4);
      const stroke = arc.strokeW;
      for (let sy = -stroke / 2; sy <= stroke / 2; sy += 0.5) {
        for (let sx = -stroke / 2; sx <= stroke / 2; sx += 0.5) {
          setPixel(x + sx, waveY + sy, 30, 215, 96, 255); // #1ED760
        }
      }
    }
  });

  return buffer;
}

const iconsDir = path.join(__dirname, 'icons');
if (!fs.existsSync(iconsDir)) {
  fs.mkdirSync(iconsDir, { recursive: true });
}

[16, 32, 48, 128].forEach((size) => {
  const rgba = drawShield(size);
  const png = createPNG(size, size, rgba);
  const filePath = path.join(iconsDir, `icon${size}.png`);
  fs.writeFileSync(filePath, png);
  console.log(`Created icon: ${filePath} (${size}x${size})`);
});
