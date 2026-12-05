import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { sendError } from './http';

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB

export interface ValidatedImage {
  buffer: Buffer;
  ext: 'jpg' | 'png' | 'webp';
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  sha256: string;
}

/**
 * Inspects leading magic bytes (not client-supplied MIME headers) to determine
 * whether the buffer is a valid JPEG, PNG, or WebP image within MAX_IMAGE_BYTES.
 */
export function validateImageBuffer(
  buffer: Buffer | undefined,
): { ok: true; image: ValidatedImage } | { ok: false; message: string } {
  if (!buffer || buffer.length === 0) {
    return { ok: false, message: 'Image file is required' };
  }

  if (buffer.length > MAX_IMAGE_BYTES) {
    return { ok: false, message: 'Image must be 4 MB or smaller' };
  }

  let detected: { ext: 'jpg' | 'png' | 'webp'; mimeType: ValidatedImage['mimeType'] } | null = null;

  // JPEG: FF D8 FF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    detected = { ext: 'jpg', mimeType: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  else if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    detected = { ext: 'png', mimeType: 'image/png' };
  }
  // WebP: "RIFF" (0..3) + "WEBP" (8..11)
  else if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    detected = { ext: 'webp', mimeType: 'image/webp' };
  }

  if (!detected) {
    return { ok: false, message: 'Image must be a valid JPEG, PNG, or WebP file' };
  }

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  return {
    ok: true,
    image: {
      buffer,
      ext: detected.ext,
      mimeType: detected.mimeType,
      sha256,
    },
  };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 1,
  },
});

/**
 * Wraps multer.single(fieldName) so file-size / multipart errors always return
 * a clean 400 JSON `{ error }` response instead of falling through as 500.
 */
export function singleImageUpload(fieldName: string) {
  const middleware = upload.single(fieldName);
  return (req: Request, res: Response, next: NextFunction) => {
    middleware(req, res, (err: unknown) => {
      if (!err) {
        return next();
      }
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return sendError(res, 400, 'Image must be 4 MB or smaller');
        }
        return sendError(res, 400, `Invalid upload (${err.code}): ensure field "${fieldName}" is used`);
      }
      return sendError(res, 400, 'Malformed multipart form upload');
    });
  };
}
