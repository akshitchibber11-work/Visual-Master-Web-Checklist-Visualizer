const MAGIC_PREFIX = 'CMLY_STATE_V1:';
const CHUNK_KEYWORD = 'cmlyState';

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i];
    for (let bit = 0; bit < 8; bit += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeUint32BE(target, offset, value) {
  target[offset] = (value >>> 24) & 0xff;
  target[offset + 1] = (value >>> 16) & 0xff;
  target[offset + 2] = (value >>> 8) & 0xff;
  target[offset + 3] = value & 0xff;
}

function readUint32BE(bytes, offset) {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

export function encodeStateToTag(stateObj) {
  const json = JSON.stringify(stateObj);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return MAGIC_PREFIX + btoa(bin);
}

export function decodeStateFromTag(text) {
  if (!text || typeof text !== 'string') return null;
  const idx = text.indexOf(MAGIC_PREFIX);
  if (idx === -1) return null;
  try {
    const b64 = text.slice(idx + MAGIC_PREFIX.length).trim().split(/\s+/)[0];
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || (!Array.isArray(parsed.nodes) && !Array.isArray(parsed.tasks))) return null;
    return parsed;
  } catch {
    return null;
  }
}

// Injects a valid PNG tEXt chunk right before IEND with accurate CRC-32
export async function embedStateInPngBlob(pngBlob, stateObj) {
  const src = new Uint8Array(await pngBlob.arrayBuffer());
  const isPng =
    src.length > 12 &&
    src[0] === 0x89 && src[1] === 0x50 && src[2] === 0x4e && src[3] === 0x47;
  if (!isPng) return pngBlob;

  const payloadText = encodeStateToTag(stateObj);
  const keyBytes = new TextEncoder().encode(CHUNK_KEYWORD);
  const valBytes = new TextEncoder().encode(payloadText);
  const chunkData = new Uint8Array(keyBytes.length + 1 + valBytes.length);
  chunkData.set(keyBytes, 0);
  chunkData[keyBytes.length] = 0; // null separator for tEXt
  chunkData.set(valBytes, keyBytes.length + 1);

  const typeBytes = new TextEncoder().encode('tEXt');
  const crcInput = new Uint8Array(4 + chunkData.length);
  crcInput.set(typeBytes, 0);
  crcInput.set(chunkData, 4);
  const chunkCrc = crc32(crcInput);

  const chunk = new Uint8Array(12 + chunkData.length);
  writeUint32BE(chunk, 0, chunkData.length);
  chunk.set(typeBytes, 4);
  chunk.set(chunkData, 8);
  writeUint32BE(chunk, 8 + chunkData.length, chunkCrc);

  // Locate IEND chunk (last 12 bytes in standard PNGs, scanned safely)
  let iendOffset = src.length - 12;
  for (let i = 8; i <= src.length - 8; i += 1) {
    if (
      src[i] === 0x49 && src[i + 1] === 0x45 &&
      src[i + 2] === 0x4e && src[i + 3] === 0x44
    ) {
      iendOffset = i - 4;
      break;
    }
  }

  const out = new Uint8Array(src.length + chunk.length);
  out.set(src.slice(0, iendOffset), 0);
  out.set(chunk, iendOffset);
  out.set(src.slice(iendOffset), iendOffset + chunk.length);

  return new Blob([out], { type: 'image/png' });
}

export async function extractStateFromPngFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isPng =
    bytes.length > 12 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;

  if (isPng) {
    let offset = 8;
    while (offset + 12 <= bytes.length) {
      const length = readUint32BE(bytes, offset);
      const type = String.fromCharCode(
        bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]
      );
      const dataStart = offset + 8;
      const dataEnd = dataStart + length;
      if (dataEnd > bytes.length) break;

      if (type === 'tEXt' || type === 'iTXt') {
        const chunkText = new TextDecoder('latin1').decode(bytes.slice(dataStart, dataEnd));
        const decoded = decodeStateFromTag(chunkText);
        if (decoded) return { source: 'png-chunk', state: decoded };
      }
      if (type === 'IEND') break;
      offset = dataEnd + 4;
    }
  }

  const fallbackDecoded = decodeStateFromTag(new TextDecoder('latin1').decode(bytes));
  if (fallbackDecoded) return { source: 'embedded-tag', state: fallbackDecoded };

  return { source: 'needs-review', state: null };
}

export function saveLocalDraft(stateObj) {
  try {
    localStorage.setItem('cmly_recovery_draft_v1', JSON.stringify({
      savedAt: new Date().toISOString(),
      state: stateObj
    }));
  } catch {
    // Ignore quota errors
  }
}

export function loadLocalDraft() {
  try {
    const raw = localStorage.getItem('cmly_recovery_draft_v1');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}