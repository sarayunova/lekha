/**
 * Minimal, dependency-free ISO/IEC 18004 QR Code generator (Byte mode, ECC Level M, Versions 1..10).
 * Intended for offline UPI payment URIs and compliance QR payloads.
 */

// [version]: [dataCodewords, totalEccCodewords, numBlocks] for ECC Level M (ISO/IEC 18004 Table 9)
const VERSION_M_SPECS: Record<number, [number, number, number]> = {
  1: [16, 10, 1],
  2: [28, 16, 1],
  3: [44, 26, 1],
  4: [64, 36, 2],
  5: [86, 48, 2],
  6: [108, 64, 4],
  7: [124, 72, 4],
  8: [154, 88, 4],
  9: [182, 110, 5],
  10: [216, 130, 5],
};

// Alignment pattern center positions per version (ISO/IEC 18004 Annex E)
const ALIGNMENT_POSITIONS: Record<number, number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(function initGaloisTables() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) {
      x ^= 0x11d;
    }
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) {
    return 0;
  }
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: Uint8Array, eccCount: number): Uint8Array {
  const gen = rsGeneratorPoly(eccCount);
  const res = new Uint8Array(eccCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[eccCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < eccCount; j++) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

function encodeUtf8Bytes(text: string): Uint8Array {
  const encoder = new TextEncoder();
  return encoder.encode(text);
}

function chooseVersion(byteLen: number): number {
  for (let v = 1; v <= 10; v++) {
    const [dataCap] = VERSION_M_SPECS[v];
    const headerBits = 4 + (v <= 9 ? 8 : 16);
    const neededCodewords = Math.ceil((headerBits + byteLen * 8) / 8);
    if (neededCodewords <= dataCap) {
      return v;
    }
  }
  throw new Error(
    `QR payload too long (${byteLen} bytes); maximum supported is 213 bytes`
  );
}

function buildCodewords(bytes: Uint8Array, version: number): Uint8Array {
  const [dataCap, totalEcc, numBlocks] = VERSION_M_SPECS[version];
  const bits: number[] = [];

  const pushBits = (value: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((value >>> i) & 1);
    }
  };

  // Byte mode indicator = 0100
  pushBits(0b0100, 4);
  pushBits(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) {
    pushBits(b, 8);
  }

  const maxBits = dataCap * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const data = new Uint8Array(dataCap);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let b = 0; b < 8; b++) {
      v = (v << 1) | bits[i + b];
    }
    data[byteIdx++] = v;
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (byteIdx < dataCap) {
    data[byteIdx++] = padBytes[padIdx % 2];
    padIdx++;
  }

  // Split into RS blocks (ISO/IEC 18004 interleaving)
  const eccPerBlock = Math.floor(totalEcc / numBlocks);
  const shortBlockLen = Math.floor(dataCap / numBlocks);
  const longBlocks = dataCap % numBlocks;
  const shortBlocks = numBlocks - longBlocks;

  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let b = 0; b < numBlocks; b++) {
    const len = shortBlockLen + (b >= shortBlocks ? 1 : 0);
    const slice = data.subarray(offset, offset + len);
    offset += len;
    dataBlocks.push(slice);
    eccBlocks.push(rsComputeEcc(slice, eccPerBlock));
  }

  const result = new Uint8Array(dataCap + totalEcc);
  let out = 0;
  const maxDataBlockLen = shortBlockLen + (longBlocks > 0 ? 1 : 0);
  for (let i = 0; i < maxDataBlockLen; i++) {
    for (let b = 0; b < numBlocks; b++) {
      if (i < dataBlocks[b].length) {
        result[out++] = dataBlocks[b][i];
      }
    }
  }
  for (let i = 0; i < eccPerBlock; i++) {
    for (let b = 0; b < numBlocks; b++) {
      result[out++] = eccBlocks[b][i];
    }
  }

  return result;
}

function drawFinder(
  modules: boolean[][],
  isFunction: boolean[][],
  row: number,
  col: number
) {
  const size = modules.length;
  for (let dy = -1; dy <= 7; dy++) {
    for (let dx = -1; dx <= 7; dx++) {
      const r = row + dy;
      const c = col + dx;
      if (r < 0 || r >= size || c < 0 || c >= size) {
        continue;
      }
      const dist = Math.max(Math.abs(dy - 3), Math.abs(dx - 3));
      const dark = dist !== 2 && dist !== 4;
      modules[r][c] = dark;
      isFunction[r][c] = true;
    }
  }
}

function drawAlignment(
  modules: boolean[][],
  isFunction: boolean[][],
  row: number,
  col: number
) {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const dist = Math.max(Math.abs(dy), Math.abs(dx));
      modules[row + dy][col + dx] = dist !== 1;
      isFunction[row + dy][col + dx] = true;
    }
  }
}

function drawFunctionPatterns(version: number): {
  modules: boolean[][];
  isFunction: boolean[][];
} {
  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false)
  );
  const isFunction = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false)
  );

  // Timing patterns
  for (let i = 0; i < size; i++) {
    modules[6][i] = i % 2 === 0;
    modules[i][6] = i % 2 === 0;
    isFunction[6][i] = true;
    isFunction[i][6] = true;
  }

  // Three finder patterns
  drawFinder(modules, isFunction, 0, 0);
  drawFinder(modules, isFunction, 0, size - 7);
  drawFinder(modules, isFunction, size - 7, 0);

  // Alignment patterns
  const pos = ALIGNMENT_POSITIONS[version];
  for (let i = 0; i < pos.length; i++) {
    for (let j = 0; j < pos.length; j++) {
      const isCorner =
        (i === 0 && j === 0) ||
        (i === 0 && j === pos.length - 1) ||
        (i === pos.length - 1 && j === 0);
      if (!isCorner) {
        drawAlignment(modules, isFunction, pos[i], pos[j]);
      }
    }
  }

  // Reserve format info bits (dark module set separately)
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      isFunction[8][i] = true;
      isFunction[i][8] = true;
    }
  }
  for (let i = size - 8; i < size; i++) {
    isFunction[8][i] = true;
    isFunction[i][8] = true;
  }
  modules[size - 8][8] = true;
  isFunction[size - 8][8] = true;

  // Version info bits for V >= 7
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) {
      rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    }
    const bits = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) !== 0;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      modules[a][b] = dark;
      isFunction[a][b] = true;
      modules[b][a] = dark;
      isFunction[b][a] = true;
    }
  }

  return { modules, isFunction };
}

function drawFormatBits(modules: boolean[][], mask: number) {
  // ECC Level M = 00
  const data = (0b00 << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) {
    rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  }
  const bits = ((data << 10) | rem) ^ 0x5412;
  const size = modules.length;

  for (let i = 0; i <= 5; i++) {
    modules[8][i] = ((bits >>> i) & 1) !== 0;
  }
  modules[8][7] = ((bits >>> 6) & 1) !== 0;
  modules[8][8] = ((bits >>> 7) & 1) !== 0;
  modules[7][8] = ((bits >>> 8) & 1) !== 0;
  for (let i = 9; i < 15; i++) {
    modules[14 - i][8] = ((bits >>> i) & 1) !== 0;
  }

  for (let i = 0; i < 8; i++) {
    modules[8][size - 1 - i] = ((bits >>> i) & 1) !== 0;
  }
  for (let i = 8; i < 15; i++) {
    modules[size - 15 + i][8] = ((bits >>> i) & 1) !== 0;
  }
  modules[size - 8][8] = true;
}

function placeCodewords(
  modules: boolean[][],
  isFunction: boolean[][],
  codewords: Uint8Array
) {
  const size = modules.length;
  let bitIdx = 0;
  const totalBits = codewords.length * 8;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) {
      right = 5;
    }
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const col = right - j;
        const upward = ((right + 1) & 2) === 0;
        const row = upward ? size - 1 - vert : vert;
        if (!isFunction[row][col] && bitIdx < totalBits) {
          const byteVal = codewords[bitIdx >>> 3];
          const bitVal = ((byteVal >>> (7 - (bitIdx & 7))) & 1) !== 0;
          modules[row][col] = bitVal;
          bitIdx++;
        }
      }
    }
  }
}

function maskCondition(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function applyMask(
  modules: boolean[][],
  isFunction: boolean[][],
  mask: number
): boolean[][] {
  return modules.map((rowArr, r) =>
    rowArr.map((val, c) =>
      !isFunction[r][c] && maskCondition(mask, r, c) ? !val : val
    )
  );
}

function penaltyScore(modules: boolean[][]): number {
  const size = modules.length;
  let penalty = 0;

  const countRuns = (getBit: (i: number, j: number) => boolean) => {
    for (let i = 0; i < size; i++) {
      let runColor = false;
      let runLen = 0;
      for (let j = 0; j < size; j++) {
        const bit = getBit(i, j);
        if (bit === runColor) {
          runLen++;
          if (runLen === 5) {
            penalty += 3;
          } else if (runLen > 5) {
            penalty++;
          }
        } else {
          runColor = bit;
          runLen = 1;
        }
      }
    }
  };

  countRuns((r, c) => modules[r][c]);
  countRuns((c, r) => modules[r][c]);

  // 2x2 blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const color = modules[r][c];
      if (
        color === modules[r][c + 1] &&
        color === modules[r + 1][c] &&
        color === modules[r + 1][c + 1]
      ) {
        penalty += 3;
      }
    }
  }

  // Finder-like 1:1:3:1:1 patterns
  const matchFinderPattern = (line: boolean[]) => {
    for (let i = 0; i <= line.length - 11; i++) {
      const isA =
        line[i] &&
        !line[i + 1] &&
        line[i + 2] &&
        line[i + 3] &&
        line[i + 4] &&
        !line[i + 5] &&
        line[i + 6] &&
        !line[i + 7] &&
        !line[i + 8] &&
        !line[i + 9] &&
        !line[i + 10];
      const isB =
        !line[i] &&
        !line[i + 1] &&
        !line[i + 2] &&
        !line[i + 3] &&
        line[i + 4] &&
        !line[i + 5] &&
        line[i + 6] &&
        line[i + 7] &&
        line[i + 8] &&
        !line[i + 9] &&
        line[i + 10];
      if (isA || isB) {
        penalty += 40;
      }
    }
  };

  for (let r = 0; r < size; r++) {
    matchFinderPattern(modules[r]);
  }
  for (let c = 0; c < size; c++) {
    matchFinderPattern(modules.map((row) => row[c]));
  }

  let dark = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) {
        dark++;
      }
    }
  }
  const total = size * size;
  const k = Math.floor(Math.abs(dark * 20 - total * 10) / total);
  penalty += k * 10;

  return penalty;
}

export function encodeQrMatrix(text: string): boolean[][] {
  if (!text) {
    throw new Error('Cannot encode empty QR payload');
  }
  const bytes = encodeUtf8Bytes(text);
  const version = chooseVersion(bytes.length);
  const codewords = buildCodewords(bytes, version);
  const { modules, isFunction } = drawFunctionPatterns(version);
  placeCodewords(modules, isFunction, codewords);

  let bestMask = 0;
  let bestScore = Infinity;
  let bestMatrix = modules;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = applyMask(modules, isFunction, mask);
    drawFormatBits(candidate, mask);
    const score = penaltyScore(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
      bestMatrix = candidate;
    }
  }
  void bestMask;
  return bestMatrix;
}

export function qrSvg(
  text: string,
  sizePx = 140,
  marginModules = 2
): string {
  const matrix = encodeQrMatrix(text);
  const dim = matrix.length + marginModules * 2;
  const parts: string[] = [];

  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix.length; c++) {
      if (matrix[r][c]) {
        const x = c + marginModules;
        const y = r + marginModules;
        parts.push(`M${x},${y}h1v1h-1z`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges"><rect width="${dim}" height="${dim}" fill="#ffffff"/><path d="${parts.join('')}" fill="#000000"/></svg>`;
}

export function qrSvgDataUri(
  text: string,
  sizePx = 140,
  marginModules = 2
): string {
  const svg = qrSvg(text, sizePx, marginModules);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
