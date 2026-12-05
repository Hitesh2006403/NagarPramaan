const areaCache = new Map<string, { area: string | null; expiresAt: number }>();
const CACHE_TTL_MS = 1000 * 60 * 60; // 1 hour

function cacheKey(lat: number, lng: number): string {
  // ~11 meter grid avoids excessive Nominatim calls while keeping local accuracy
  return `${lat.toFixed(4)},${lng.toFixed(4)}`;
}

/**
 * Resolves a human-readable neighborhood/area name from WGS84 coordinates
 * using OpenStreetMap Nominatim with an in-memory cache and strict timeout.
 * Returns null cleanly if offline, timed out, or running automated tests.
 */
export async function reverseGeocodeArea(
  lat: number | null | undefined,
  lng: number | null | undefined,
  options?: { allowInTest?: boolean; timeoutMs?: number },
): Promise<string | null> {
  if (
    lat == null ||
    lng == null ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    (Math.abs(lat) < 0.001 && Math.abs(lng) < 0.001)
  ) {
    return null;
  }

  if (process.env.NODE_ENV === 'test' && !options?.allowInTest) {
    return null;
  }

  const key = cacheKey(lat, lng);
  const now = Date.now();
  const cached = areaCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.area;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options?.timeoutMs ?? 2000);

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat,
    )}&lon=${encodeURIComponent(lng)}&zoom=16&addressdetails=1`;

    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'NagarPramaan-CivicVerification/1.0',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      areaCache.set(key, { area: null, expiresAt: now + 60_000 });
      return null;
    }

    const body = (await res.json()) as {
      display_name?: string;
      address?: {
        neighbourhood?: string;
        suburb?: string;
        quarter?: string;
        village?: string;
        town?: string;
        road?: string;
        city_district?: string;
        city?: string;
        state_district?: string;
        state?: string;
      };
    };

    const addr = body.address;
    let area: string | null = null;
    if (addr) {
      const localPart =
        addr.neighbourhood ??
        addr.suburb ??
        addr.quarter ??
        addr.village ??
        addr.town ??
        addr.city_district ??
        addr.road;
      const cityPart = addr.city ?? addr.state_district ?? addr.state;
      const parts = [localPart, cityPart].filter(
        (v, idx, arr): v is string =>
          Boolean(v && v.trim()) && arr.indexOf(v) === idx,
      );
      if (parts.length > 0) {
        area = parts.slice(0, 2).join(', ');
      }
    }

    if (!area && typeof body.display_name === 'string' && body.display_name.trim()) {
      area = body.display_name
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 2)
        .join(', ');
    }

    areaCache.set(key, { area: area ?? null, expiresAt: now + CACHE_TTL_MS });
    return area ?? null;
  } catch {
    areaCache.set(key, { area: null, expiresAt: now + 60_000 });
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
