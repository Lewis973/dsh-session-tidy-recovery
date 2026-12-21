import { zstdDecompressSync } from 'node:zlib';

const ZSTD_MAGIC = 0xfd2fb528;

/** Scan concatenated Zstandard frames without decompressing. Mirrors DSH's own strict scan. */
export function scanZstdFrames(buffer) {
  const frames = [];
  let offset = 0;
  while (offset < buffer.length) {
    const start = offset;
    if (buffer.length - offset < 4) return { frames, tornStart: start };
    if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC) {
      throw new Error(`invalid frame magic at byte ${offset}`);
    }
    offset += 4;
    if (offset === buffer.length) return { frames, tornStart: start };
    const descriptor = buffer.readUInt8(offset);
    offset += 1;
    if ((descriptor & 0x18) !== 0) throw new Error(`reserved frame-header bit at byte ${offset - 1}`);
    const contentSizeFlag = descriptor >>> 6;
    const singleSegment = (descriptor & 0x20) !== 0;
    const checksum = (descriptor & 0x04) !== 0;
    const dictionaryFlag = descriptor & 0x03;
    const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag;
    const contentSizeBytes = contentSizeFlag === 0 ? (singleSegment ? 1 : 0) : 1 << contentSizeFlag;
    const remainingHeaderBytes = (singleSegment ? 0 : 1) + dictionaryBytes + contentSizeBytes;
    if (buffer.length - offset < remainingHeaderBytes) return { frames, tornStart: start };
    offset += remainingHeaderBytes;
    for (;;) {
      if (buffer.length - offset < 3) return { frames, tornStart: start };
      const blockHeader = buffer.readUIntLE(offset, 3);
      offset += 3;
      const lastBlock = (blockHeader & 1) !== 0;
      const blockType = (blockHeader >>> 1) & 0x03;
      const blockSize = blockHeader >>> 3;
      if (blockType === 0x03) throw new Error(`reserved block type at byte ${offset - 3}`);
      const payloadBytes = blockType === 0x01 ? 1 : blockSize;
      if (buffer.length - offset < payloadBytes) return { frames, tornStart: start };
      offset += payloadBytes;
      if (lastBlock) break;
    }
    if (checksum) {
      if (buffer.length - offset < 4) return { frames, tornStart: start };
      offset += 4;
    }
    frames.push({ start, end: offset });
  }
  return { frames };
}

/** Decode every frame; any structural, checksum, or truncation problem fails closed. */
export function decodeZstdLog(buffer) {
  let scanned;
  try { scanned = scanZstdFrames(buffer); } catch (error) {
    return { ok: false, error: String(error.message || error), frames: 0 };
  }
  if (scanned.tornStart !== undefined) {
    return { ok: false, error: `incomplete zstd frame at byte ${scanned.tornStart}`, torn: true, frames: scanned.frames.length };
  }
  if (scanned.frames.length === 0) return { ok: false, error: 'empty zstd log', frames: 0 };
  let text = '';
  for (let i = 0; i < scanned.frames.length; i += 1) {
    const { start, end } = scanned.frames[i];
    try { text += zstdDecompressSync(buffer.subarray(start, end)).toString('utf8'); }
    catch (error) { return { ok: false, error: `frame ${i + 1} failed validation: ${String(error.message || error)}`, frames: scanned.frames.length }; }
  }
  return { ok: true, text, frames: scanned.frames.length };
}
