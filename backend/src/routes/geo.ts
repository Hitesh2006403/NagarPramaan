import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { formatGeoLabel } from '../lib/forensics/gpsForensics';
import { reverseGeocodeArea } from '../lib/forensics/reverseGeocode';
import { requireAuth } from '../lib/permissions/auth';
import { parseWithSchema, sendError } from '../lib/validation/http';

export const geoRouter = Router();

const reverseQuerySchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
});

/**
 * GET /api/geo/reverse?lat=...&lng=...
 * Resolves coordinates to a human-readable neighborhood/area label for camera geo-tags.
 */
geoRouter.get('/geo/reverse', requireAuth, async (req: Request, res: Response) => {
  const parsed = parseWithSchema(reverseQuerySchema, req.query);
  if (!parsed.ok) {
    return sendError(res, 400, parsed.message);
  }

  const { lat, lng } = parsed.data;
  const areaName = await reverseGeocodeArea(lat, lng, { timeoutMs: 2500 });
  const coordsLabel = formatGeoLabel(lat, lng);

  return res.status(200).json({
    area_name: areaName,
    geo_label: areaName && coordsLabel ? `${areaName} · ${coordsLabel}` : coordsLabel,
  });
});
