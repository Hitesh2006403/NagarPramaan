import { haversineDistanceMeters } from '../forensics/gpsForensics';
import { getSupabaseAdminClient } from '../supabase/admin';

export interface WardBoundaryRow {
  id: string;
  name: string;
  center_lat: number | null;
  center_lng: number | null;
  radius_m: number | null;
  boundary_geojson: unknown | null;
  keywords: unknown | null;
}

export interface WardResolutionResult {
  wardId: string;
  wardName: string;
  matchSource: 'POLYGON' | 'RADIUS' | 'KEYWORD' | 'PROVIDED' | 'FALLBACK_UNCERTAIN';
  uncertain: boolean;
  reason: string;
}

function pointInRing(point: [number, number], ring: number[][]): boolean {
  const [px, py] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]?.[0];
    const yi = ring[i]?.[1];
    const xj = ring[j]?.[0];
    const yj = ring[j]?.[1];
    if (
      typeof xi !== 'number' ||
      typeof yi !== 'number' ||
      typeof xj !== 'number' ||
      typeof yj !== 'number'
    ) {
      continue;
    }
    const intersects =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInGeoJson(lat: number, lng: number, geojson: unknown): boolean {
  if (!geojson || typeof geojson !== 'object') return false;
  const obj = geojson as {
    type?: string;
    coordinates?: unknown;
    geometry?: { type?: string; coordinates?: unknown };
  };
  const geom = obj.type === 'Feature' && obj.geometry ? obj.geometry : obj;
  if (!geom || !Array.isArray(geom.coordinates)) return false;

  const pt: [number, number] = [lng, lat];
  if (geom.type === 'Polygon') {
    const rings = geom.coordinates as number[][][];
    if (!rings[0] || !pointInRing(pt, rings[0])) return false;
    for (let h = 1; h < rings.length; h += 1) {
      if (rings[h] && pointInRing(pt, rings[h]!)) return false;
    }
    return true;
  }
  if (geom.type === 'MultiPolygon') {
    const polys = geom.coordinates as number[][][][];
    return polys.some((poly) => {
      if (!poly[0] || !pointInRing(pt, poly[0])) return false;
      for (let h = 1; h < poly.length; h += 1) {
        if (poly[h] && pointInRing(pt, poly[h]!)) return false;
      }
      return true;
    });
  }
  return false;
}

/**
 * Resolves the target municipal ward from GPS coordinates, configurable GeoJSON boundaries,
 * ward centroids/radii, area keywords, or citizen-provided fallback ward.
 * Flags `uncertain: true` when no boundary/centroid/keyword matches and ward was not explicitly valid.
 */
export async function resolveWardFromLocation(input: {
  latitude: number | null;
  longitude: number | null;
  areaName: string | null;
  providedWardId?: string | null;
}): Promise<WardResolutionResult> {
  const admin = getSupabaseAdminClient();
  const { data: wardsData, error } = await admin
    .from('wards')
    .select('id, name, center_lat, center_lng, radius_m, boundary_geojson, keywords')
    .order('created_at', { ascending: true });

  if (error || !wardsData || wardsData.length === 0) {
    throw new Error('No municipal wards are configured in the database');
  }

  const wards = wardsData as WardBoundaryRow[];
  const hasGps = input.latitude !== null && input.longitude !== null;
  const anyGeoConfigured = wards.some(
    (w) =>
      w.boundary_geojson !== null ||
      (typeof w.center_lat === 'number' && typeof w.center_lng === 'number'),
  );

  // 1. Exact GeoJSON boundary polygon match
  if (hasGps) {
    for (const w of wards) {
      if (pointInGeoJson(input.latitude!, input.longitude!, w.boundary_geojson)) {
        return {
          wardId: w.id,
          wardName: w.name,
          matchSource: 'POLYGON',
          uncertain: false,
          reason: `GPS matched ${w.name} boundary polygon.`,
        };
      }
    }

    // 2. Nearest centroid within configured radius
    let best: { ward: WardBoundaryRow; dist: number } | null = null;
    for (const w of wards) {
      if (typeof w.center_lat === 'number' && typeof w.center_lng === 'number') {
        const dist = haversineDistanceMeters(
          input.latitude!,
          input.longitude!,
          w.center_lat,
          w.center_lng,
        );
        const radius = typeof w.radius_m === 'number' && w.radius_m > 0 ? w.radius_m : 3500;
        if (dist <= radius && (!best || dist < best.dist)) {
          best = { ward: w, dist };
        }
      }
    }
    if (best) {
      return {
        wardId: best.ward.id,
        wardName: best.ward.name,
        matchSource: 'RADIUS',
        uncertain: false,
        reason: `GPS (${Math.round(best.dist)} m from ward center) matched ${best.ward.name}.`,
      };
    }
  }

  // 3. Reverse-geocoded area keyword / ward name match
  if (input.areaName) {
    const areaLower = input.areaName.toLowerCase();
    for (const w of wards) {
      const kws = Array.isArray(w.keywords)
        ? w.keywords.filter((k): k is string => typeof k === 'string')
        : [];
      const candidates = [w.name, ...kws].map((s) => s.toLowerCase().trim()).filter(Boolean);
      if (candidates.some((kw) => areaLower.includes(kw) || kw.includes(areaLower))) {
        return {
          wardId: w.id,
          wardName: w.name,
          matchSource: 'KEYWORD',
          uncertain: false,
          reason: `Area "${input.areaName}" matched ward ${w.name}.`,
        };
      }
    }
  }

  // 4. Caller-provided ward fallback
  if (input.providedWardId) {
    const provided = wards.find((w) => w.id === input.providedWardId);
    if (provided) {
      // Only flag ward uncertain if GPS explicitly missed configured boundaries
      const missedConfiguredGeo = hasGps && anyGeoConfigured;
      return {
        wardId: provided.id,
        wardName: provided.name,
        matchSource: 'PROVIDED',
        uncertain: missedConfiguredGeo,
        reason: missedConfiguredGeo
          ? `GPS coordinates fall outside configured ward boundaries; kept ${provided.name} for manual review.`
          : `Assigned citizen-selected ward ${provided.name}.`,
      };
    }
  }

  // 5. Fallback when no boundary/provided ward resolved -> needs manual review
  const fallback = wards[0]!;
  return {
    wardId: fallback.id,
    wardName: fallback.name,
    matchSource: 'FALLBACK_UNCERTAIN',
    uncertain: true,
    reason: hasGps
      ? 'GPS did not match any configured ward boundary; queued for manual officer ward assignment.'
      : 'No GPS or ward boundary match available; queued for manual officer ward assignment.',
  };
}
