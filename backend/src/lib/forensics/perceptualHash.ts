import sharp from 'sharp';

/**
 * Computes a 64-bit difference perceptual hash (dHash, 16-char lowercase hex)
 * for JPEG, PNG, or WebP buffers.
 *
 * For tall camera frames (height >= 40), hashes the top 85% scene region so a
 * timestamped bottom geo-tag footer does not defeat visual duplicate detection.
 */
export async function computePerceptualHash(buffer: Buffer): Promise<string | null> {
  try {
    const img = sharp(buffer);
    const meta = await img.metadata();
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;

    if (width <= 0 || height <= 0) {
      return null;
    }

    const pipeline =
      height >= 40
        ? sharp(buffer).extract({
            left: 0,
            top: 0,
            width,
            height: Math.max(8, Math.floor(height * 0.85)),
          })
        : sharp(buffer);

    const raw = await pipeline
      .grayscale()
      .resize(9, 8, { fit: 'fill' })
      .raw()
      .toBuffer();

    if (raw.length < 72) {
      return null;
    }

    let bits = '';
    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 8; x += 1) {
        const left = raw[y * 9 + x]!;
        const right = raw[y * 9 + x + 1]!;
        bits += left < right ? '1' : '0';
      }
    }

    let hex = '';
    for (let i = 0; i < 64; i += 4) {
      hex += Number.parseInt(bits.slice(i, i + 4), 2).toString(16);
    }
    return hex;
  } catch {
    return null;
  }
}

/**
 * Counts differing bits between two 16-char hex dHashes (0..64).
 */
export function perceptualHammingDistance(hashA: string, hashB: string): number {
  if (hashA.length !== 16 || hashB.length !== 16) {
    return 64;
  }
  let distance = 0;
  for (let i = 0; i < 16; i += 1) {
    const xor = Number.parseInt(hashA[i]!, 16) ^ Number.parseInt(hashB[i]!, 16);
    if (Number.isNaN(xor)) return 64;
    let n = xor;
    while (n > 0) {
      distance += n & 1;
      n >>= 1;
    }
  }
  return distance;
}

/**
 * Returns true if the perceptual hash has meaningful visual texture (non-solid image)
 * so flat/uniform test fixtures do not trigger false duplicate alerts.
 */
export function isInformativePerceptualHash(hash: string | null | undefined): hash is string {
  if (!hash || hash.length !== 16) return false;
  let ones = 0;
  for (let i = 0; i < 16; i += 1) {
    let n = Number.parseInt(hash[i]!, 16);
    if (Number.isNaN(n)) return false;
    while (n > 0) {
      ones += n & 1;
      n >>= 1;
    }
  }
  return ones >= 4 && ones <= 60;
}
