import type { Response } from 'express';
import type { z } from 'zod';

export type HttpErrorStatus = 400 | 401 | 403 | 404 | 409 | 500;

/**
 * Sends a uniform `{ error: string }` JSON error response.
 * Never exposes database error details or stack traces to clients.
 */
export function sendError(res: Response, status: HttpErrorStatus, message: string) {
  return res.status(status).json({ error: message });
}

export type ParseResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string };

/**
 * Validates unknown input with a Zod schema and formats a concise error message.
 */
export function parseWithSchema<T>(
  schema: z.ZodType<T>,
  input: unknown,
): ParseResult<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const path = first?.path?.length ? `${first.path.join('.')}: ` : '';
    return {
      ok: false,
      message: `${path}${first?.message ?? 'Invalid request payload'}`,
    };
  }
  return { ok: true, data: parsed.data };
}
