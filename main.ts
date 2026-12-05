// main.ts — THE WORLD, Sunday 6 December 2026.
//
// Entry point for the make.fun image bounty
// u-nenkmaulana98-ops-today-s-news-in-one-image-sum-up-b7b495f1.
// It takes the illustrated front page (entry.png, 1024x1024) bundled
// with this repo, checks it is a well-formed PNG, and copies it into
// the output directory.
//
// Checks performed:
//   - 8-byte PNG signature
//   - file size at most 1 MiB
//   - first chunk is a 13-byte IHDR with width and height exactly 1024
//   - IHDR CRC matches the bytes it covers
//   - last chunk is IEND with the standard CRC 0xAE426082
//
// Usage:
//   node main.ts [output-dir]
//   MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const MAX_FILE_BYTES = 1024 * 1024;
const EXPECTED_WIDTH = 1024;
const EXPECTED_HEIGHT = 1024;
const IEND_CRC = 0xae426082;

// CRC-32 (IEEE) over a buffer, built lazily on first use.
let crcTable: number[] | undefined;
function crc32(data: Buffer): number {
  if (!crcTable) {
    crcTable = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of data) {
    crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function fail(message: string): never {
  throw new Error(`entry.png validation failed: ${message}`);
}

// Walk every chunk from `offset` to the end of the file, verifying each
// chunk's CRC (computed over its type + data bytes) and that no chunk
// length runs past the end of the file. Returns the type of the last
// chunk seen, which must be IEND for a complete PNG. This catches a
// corrupt IDAT or ancillary chunk that the IHDR/IEND spot checks miss.
function walkChunks(png: Buffer, offset: number): string {
  let cursor = offset;
  let lastType = "";
  let count = 0;
  while (cursor + 8 <= png.length) {
    const length = png.readUInt32BE(cursor);
    const type = png.subarray(cursor + 4, cursor + 8).toString("ascii");
    const dataStart = cursor + 8;
    const crcStart = dataStart + length;
    if (crcStart + 4 > png.length) {
      fail(`chunk ${type} at ${cursor} runs past the end of the file`);
    }
    const stored = png.readUInt32BE(crcStart);
    const computed = crc32(png.subarray(cursor + 4, crcStart));
    if (stored !== computed) {
      fail(
        `chunk ${type} at ${cursor} has CRC 0x${stored.toString(16)}, expected 0x${computed.toString(16)}`,
      );
    }
    lastType = type;
    count++;
    cursor = crcStart + 4;
    if (type === "IEND") break;
  }
  if (cursor !== png.length) {
    fail(`trailing ${png.length - cursor} bytes after the IEND chunk`);
  }
  if (count === 0) {
    fail("no chunks found after the signature");
  }
  return lastType;
}

function main(): void {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = join(here, "entry.png");
  const outDir =
    process.env.MAKEFUN_OUTPUT_DIR ??
    process.argv[2] ??
    join(process.cwd(), "output");
  const destination = join(outDir, "entry.png");

  const png = readFileSync(source);

  if (png.length > MAX_FILE_BYTES) {
    fail(`is ${png.length} bytes, over the 1 MiB limit`);
  }
  if (!png.subarray(0, 8).equals(PNG_SIGNATURE)) {
    fail("does not start with the PNG signature");
  }

  // IHDR occupies bytes 8..33: length (4) + "IHDR" (4) + 13 data bytes
  // + CRC (4). Width is a big-endian uint32 at offset 16, height at 20.
  if (png.readUInt32BE(8) !== 13 || png.subarray(12, 16).toString("ascii") !== "IHDR") {
    fail("first chunk is not a 13-byte IHDR");
  }
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  if (width !== EXPECTED_WIDTH || height !== EXPECTED_HEIGHT) {
    fail(`must be exactly 1024x1024, got ${width}x${height}`);
  }
  const ihdrCrc = png.readUInt32BE(29);
  const ihdrExpected = crc32(png.subarray(12, 29));
  if (ihdrCrc !== ihdrExpected) {
    fail(`IHDR CRC 0x${ihdrCrc.toString(16)} != 0x${ihdrExpected.toString(16)}`);
  }

  // Walk every chunk from the first (IHDR at offset 8) to the end,
  // verifying each chunk's CRC and that the chain ends cleanly on IEND.
  const lastChunk = walkChunks(png, 8);
  if (lastChunk !== "IEND") {
    fail(`last chunk is ${lastChunk}, expected IEND`);
  }
  // IEND's CRC is the standard constant for the empty IEND chunk.
  const iendCrc = png.readUInt32BE(png.length - 4);
  if (iendCrc !== IEND_CRC) {
    fail(`IEND CRC is 0x${iendCrc.toString(16)}, expected 0xae426082`);
  }

  mkdirSync(outDir, { recursive: true });
  writeFileSync(destination, png);
  console.log("THE WORLD — 6 December 2026");
  console.log(`entry.png: ${width}x${height}, ${png.length} bytes, PNG valid`);
  console.log(`copied to ${destination}`);
}

main();
