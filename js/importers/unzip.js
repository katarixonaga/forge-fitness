// Minimal lazy ZIP reader. Reads the central directory once, then each entry on demand.
// Works on Blob/File (sliced reads, so a 500 MB export is never loaded whole) and on
// ArrayBuffer/Uint8Array. Supports stored (0) and deflate (8), data descriptors and ZIP64.

const SIG_EOCD = 0x06054b50;
const SIG_Z64_LOCATOR = 0x07064b50;
const SIG_Z64_EOCD = 0x06064b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

function view(u8) { return new DataView(u8.buffer, u8.byteOffset, u8.byteLength); }

function u64(dv, at) {
  const v = dv.getBigUint64(at, true);
  if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('ZIP64 value too large');
  return Number(v);
}

/** Uniform random-access reader over the supported input types. */
function makeReader(input) {
  if (input instanceof ArrayBuffer) input = new Uint8Array(input);
  else if (ArrayBuffer.isView(input) && !(input instanceof Uint8Array)) {
    input = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  if (input instanceof Uint8Array) {
    const data = input;
    return { size: data.length, read: async (s, e) => data.subarray(s, e) };
  }
  if (input && typeof input.slice === 'function' && typeof input.size === 'number') {
    const blob = input;
    return { size: blob.size, read: async (s, e) => new Uint8Array(await blob.slice(s, e).arrayBuffer()) };
  }
  throw new TypeError('readZip expects a Blob/File, ArrayBuffer or Uint8Array');
}

const utf8 = new TextDecoder('utf-8');
const utf8Strict = new TextDecoder('utf-8', { fatal: true });
const latin1 = new TextDecoder('latin1');

function decodeName(bytes, isUtf8) {
  if (isUtf8) return utf8.decode(bytes);
  // Flag not set: most tools still write UTF-8, fall back to latin1 for legacy CP437 names.
  try { return utf8Strict.decode(bytes); } catch { return latin1.decode(bytes); }
}

async function inflateRaw(data) {
  if (!data.length) return new Uint8Array(0);
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Parse a ZIP archive.
 * @param {Blob|File|ArrayBuffer|Uint8Array} input
 * @returns {Promise<Array<{path:string,size:number,compressedSize:number,method:number,
 *   text:()=>Promise<string>, bytes:()=>Promise<Uint8Array>}>>}
 */
export async function readZip(input) {
  const r = makeReader(input);
  if (r.size < 22) throw new Error('Not a ZIP file (too small)');

  // The end-of-central-directory record is in the last 22 + up to 65535 (comment) bytes.
  const tailLen = Math.min(r.size, 22 + 0xffff);
  const tailStart = r.size - tailLen;
  const tail = await r.read(tailStart, r.size);
  const tv = view(tail);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tv.getUint32(i, true) === SIG_EOCD) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Not a ZIP file (end of central directory not found)');

  let total = tv.getUint16(eocd + 10, true);
  let cdSize = tv.getUint32(eocd + 12, true);
  let cdOffset = tv.getUint32(eocd + 16, true);

  if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    // ZIP64: a 20-byte locator sits right before the classic EOCD record.
    const loc = eocd - 20;
    if (loc < 0 || tv.getUint32(loc, true) !== SIG_Z64_LOCATOR) {
      throw new Error('ZIP64 archive without a ZIP64 locator, cannot read it');
    }
    const z64At = u64(tv, loc + 8);
    const rec = await r.read(z64At, z64At + 56);
    const rv = view(rec);
    if (rec.length < 56 || rv.getUint32(0, true) !== SIG_Z64_EOCD) throw new Error('Corrupt ZIP64 end record');
    total = u64(rv, 32);
    cdSize = u64(rv, 40);
    cdOffset = u64(rv, 48);
  }

  const cd = await r.read(cdOffset, cdOffset + cdSize);
  const cv = view(cd);
  const entries = [];
  let p = 0;
  for (let n = 0; n < total; n++) {
    if (p + 46 > cd.length || cv.getUint32(p, true) !== SIG_CENTRAL) {
      throw new Error('Corrupt ZIP central directory');
    }
    const flags = cv.getUint16(p + 8, true);
    const method = cv.getUint16(p + 10, true);
    let compressedSize = cv.getUint32(p + 20, true);
    let size = cv.getUint32(p + 24, true);
    const nameLen = cv.getUint16(p + 28, true);
    const extraLen = cv.getUint16(p + 30, true);
    const commentLen = cv.getUint16(p + 32, true);
    let offset = cv.getUint32(p + 42, true);
    const name = decodeName(cd.subarray(p + 46, p + 46 + nameLen), (flags & 0x800) !== 0);

    if (size === 0xffffffff || compressedSize === 0xffffffff || offset === 0xffffffff) {
      // ZIP64 extra field (id 0x0001) holds only the values that overflowed, in this order.
      let e = p + 46 + nameLen;
      const end = e + extraLen;
      while (e + 4 <= end) {
        const id = cv.getUint16(e, true);
        const len = cv.getUint16(e + 2, true);
        if (id === 0x0001) {
          let q = e + 4;
          if (size === 0xffffffff) { size = u64(cv, q); q += 8; }
          if (compressedSize === 0xffffffff) { compressedSize = u64(cv, q); q += 8; }
          if (offset === 0xffffffff) { offset = u64(cv, q); q += 8; }
          break;
        }
        e += 4 + len;
      }
    }
    p += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue; // directory entry

    // Sizes always come from the central directory, so data descriptors (flag bit 3,
    // zeros in the local header) need no special handling.
    const raw = async () => {
      const lh = await r.read(offset, offset + 30);
      const lv = view(lh);
      if (lh.length < 30 || lv.getUint32(0, true) !== SIG_LOCAL) throw new Error(`Corrupt local header for ${name}`);
      const start = offset + 30 + lv.getUint16(26, true) + lv.getUint16(28, true);
      return r.read(start, start + compressedSize);
    };
    const bytes = async () => {
      if (flags & 1) throw new Error(`${name} is encrypted, password-protected ZIPs are not supported`);
      const data = await raw();
      if (method === 0) return data.slice(); // copy so callers never alias the input buffer
      if (method === 8) return inflateRaw(data);
      throw new Error(`${name} uses unsupported compression method ${method}`);
    };
    entries.push({
      path: name,
      size,
      compressedSize,
      method,
      bytes,
      text: async () => utf8.decode(await bytes()), // TextDecoder drops a leading BOM
    });
  }
  return entries;
}
