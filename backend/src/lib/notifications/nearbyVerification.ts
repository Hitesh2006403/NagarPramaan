import type {
  CitizenResponseInput,
  ComplaintStatus,
  Department,
} from '../../../types/enums';
import type { NearbyVerificationSummary } from '../../../types/api';
import { haversineDistanceMeters } from '../forensics/gpsForensics';
import { getSupabaseAdminClient } from '../supabase/admin';

export const NEARBY_VERIFY_RADIUS_METERS = 3000;

export const NEARBY_VERIFIABLE_STATUSES: ReadonlySet<ComplaintStatus> = new Set([
  'AWAITING_CITIZEN',
  'CITIZEN_ACCEPTS',
  'CITIZEN_REJECTS',
  'OFFICER_REVIEW',
  'DISPUTE_REVIEW',
]);

export interface NearbyResponseRow {
  complaint_id: string;
  citizen_id: string;
  response: CitizenResponseInput;
  comment: string | null;
  quality_rating: number | null;
  verification_source?: string | null;
  distance_meters?: number | null;
  created_at: string;
}

const DEPT_KN: Record<Department, string> = {
  PWD: 'ಲೋಕೋಪಯೋಗಿ ಇಲಾಖೆ (PWD)',
  BWSSB: 'ಜಲಮಂಡಳಿ (BWSSB)',
  ELECTRICAL: 'ವಿದ್ಯುತ್ ಇಲಾಖೆ',
  MUNICIPAL: 'ಸ್ಥಳೀಯ ಪುರಸಭೆ',
  MANUAL_REVIEW: 'ವಾರ್ಡ್ ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ',
};

/**
 * Updates a citizen's last known GPS position in `profiles` for proximity notifications.
 */
export async function updateCitizenLastLocation(
  userId: string,
  lat: number | null,
  lng: number | null,
): Promise<void> {
  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return;
  }
  const admin = getSupabaseAdminClient();
  await admin
    .from('profiles')
    .update({
      last_lat: lat,
      last_lng: lng,
      last_location_at: new Date().toISOString(),
    })
    .eq('id', userId)
    .eq('role', 'CITIZEN');
}

/**
 * Summarizes independent nearby citizen responses for the active repair round.
 */
export function summarizeNearbyResponses(
  rows: NearbyResponseRow[],
  roundAfterMs: number,
): NearbyVerificationSummary | undefined {
  const nearbyRows = rows.filter(
    (r) =>
      r.verification_source === 'NEARBY_CITIZEN' &&
      Date.parse(r.created_at) >= roundAfterMs,
  );
  if (nearbyRows.length === 0) {
    return undefined;
  }

  let fixedCount = 0;
  let partialCount = 0;
  let notFixedCount = 0;
  let starSum = 0;
  let starCount = 0;

  for (const r of nearbyRows) {
    if (r.response === 'FIXED') fixedCount += 1;
    else if (r.response === 'PARTIALLY_FIXED') partialCount += 1;
    else if (r.response === 'NOT_FIXED') notFixedCount += 1;

    if (typeof r.quality_rating === 'number' && r.quality_rating >= 1 && r.quality_rating <= 5) {
      starSum += r.quality_rating;
      starCount += 1;
    }
  }

  return {
    fixed_count: fixedCount,
    partially_fixed_count: partialCount,
    not_fixed_count: notFixedCount,
    total_count: nearbyRows.length,
    avg_quality_rating: starCount > 0 ? Math.round((starSum / starCount) * 10) / 10 : null,
    recent_comments: nearbyRows
      .slice()
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, 10)
      .map((r) => ({
        response: r.response,
        comment: r.comment,
        quality_rating: r.quality_rating ?? null,
        distance_meters: r.distance_meters ?? null,
        created_at: r.created_at,
      })),
  };
}

/**
 * Discovers registered CITIZEN users near the complaint site (excluding the original complainant):
 * - Last known GPS position within 3km
 * - Assigned ward matches complaint ward
 * - Prior complaints filed in same ward or within 3km
 * - Supporters who voted on this complaint or other complaints in the ward
 */
export async function findEligibleNearbyCitizens(complaint: {
  id: string;
  citizen_id: string;
  ward_id: string;
  latitude: number | null;
  longitude: number | null;
}): Promise<Map<string, number | null>> {
  const admin = getSupabaseAdminClient();
  const matched = new Map<string, number | null>();

  const hasCoords =
    typeof complaint.latitude === 'number' && typeof complaint.longitude === 'number';

  const [profilesRes, areaComplaintsRes, wardVotesRes] = await Promise.all([
    admin
      .from('profiles')
      .select('id, ward_id, last_lat, last_lng')
      .eq('role', 'CITIZEN')
      .neq('id', complaint.citizen_id),
    admin
      .from('complaints')
      .select('id, citizen_id, ward_id, latitude, longitude')
      .neq('citizen_id', complaint.citizen_id),
    admin
      .from('complaint_votes')
      .select('user_id, complaint_id')
      .neq('user_id', complaint.citizen_id),
  ]);

  const citizenProfileById = new Map<
    string,
    { ward_id: string | null; last_lat: number | null; last_lng: number | null }
  >();
  for (const p of profilesRes.data ?? []) {
    citizenProfileById.set(p.id, {
      ward_id: p.ward_id ?? null,
      last_lat: typeof p.last_lat === 'number' ? p.last_lat : null,
      last_lng: typeof p.last_lng === 'number' ? p.last_lng : null,
    });

    let dist: number | null = null;
    if (hasCoords && typeof p.last_lat === 'number' && typeof p.last_lng === 'number') {
      dist = Math.round(
        haversineDistanceMeters(complaint.latitude!, complaint.longitude!, p.last_lat, p.last_lng),
      );
      if (dist <= NEARBY_VERIFY_RADIUS_METERS) {
        matched.set(p.id, dist);
        continue;
      }
    }

    if (p.ward_id && p.ward_id === complaint.ward_id) {
      matched.set(p.id, dist);
    }
  }

  const wardComplaintIds = new Set<string>([complaint.id]);
  for (const c of areaComplaintsRes.data ?? []) {
    if (!citizenProfileById.has(c.citizen_id)) continue;
    if (c.ward_id === complaint.ward_id) {
      wardComplaintIds.add(c.id);
    }

    let dist: number | null = matched.get(c.citizen_id) ?? null;
    if (hasCoords && typeof c.latitude === 'number' && typeof c.longitude === 'number') {
      const cDist = Math.round(
        haversineDistanceMeters(complaint.latitude!, complaint.longitude!, c.latitude, c.longitude),
      );
      if (cDist <= NEARBY_VERIFY_RADIUS_METERS) {
        if (dist === null || cDist < dist) dist = cDist;
        matched.set(c.citizen_id, dist);
        continue;
      }
    }

    if (c.ward_id === complaint.ward_id && !matched.has(c.citizen_id)) {
      matched.set(c.citizen_id, dist);
    }
  }

  for (const v of wardVotesRes.data ?? []) {
    if (!citizenProfileById.has(v.user_id)) continue;
    if (v.complaint_id === complaint.id || wardComplaintIds.has(v.complaint_id)) {
      if (!matched.has(v.user_id)) {
        const p = citizenProfileById.get(v.user_id)!;
        const dist =
          hasCoords && p.last_lat !== null && p.last_lng !== null
            ? Math.round(
                haversineDistanceMeters(
                  complaint.latitude!,
                  complaint.longitude!,
                  p.last_lat,
                  p.last_lng,
                ),
              )
            : null;
        matched.set(v.user_id, dist);
      }
    }
  }

  return matched;
}

/**
 * Checks whether a signed-in non-owner citizen is eligible to inspect/verify
 * a nearby repair (either via proximity GPS, existing notification, vote, or ward history).
 */
export async function checkCitizenNearbyEligibility(input: {
  userId: string;
  complaint: {
    id: string;
    citizen_id: string;
    ward_id: string;
    latitude: number | null;
    longitude: number | null;
  };
  callerLat?: number | null;
  callerLng?: number | null;
}): Promise<{ eligible: boolean; distanceMeters: number | null }> {
  const { userId, complaint, callerLat, callerLng } = input;
  if (userId === complaint.citizen_id) {
    return { eligible: false, distanceMeters: null };
  }

  const hasCompCoords =
    typeof complaint.latitude === 'number' && typeof complaint.longitude === 'number';

  if (
    hasCompCoords &&
    typeof callerLat === 'number' &&
    typeof callerLng === 'number' &&
    Number.isFinite(callerLat) &&
    Number.isFinite(callerLng)
  ) {
    const dist = Math.round(
      haversineDistanceMeters(complaint.latitude!, complaint.longitude!, callerLat, callerLng),
    );
    if (dist <= NEARBY_VERIFY_RADIUS_METERS) {
      return { eligible: true, distanceMeters: dist };
    }
  }

  const admin = getSupabaseAdminClient();
  const { data: notif } = await admin
    .from('citizen_notifications')
    .select('id, distance_meters')
    .eq('user_id', userId)
    .eq('complaint_id', complaint.id)
    .limit(1)
    .maybeSingle();

  if (notif) {
    return { eligible: true, distanceMeters: notif.distance_meters ?? null };
  }

  const nearbyMap = await findEligibleNearbyCitizens(complaint);
  if (nearbyMap.has(userId)) {
    return { eligible: true, distanceMeters: nearbyMap.get(userId) ?? null };
  }

  return { eligible: false, distanceMeters: null };
}

/**
 * Creates idempotent in-app verification alerts in `citizen_notifications`
 * for all nearby registered citizens when a repair completes and awaits confirmation.
 */
export async function notifyNearbyCitizensOfRepair(complaintId: string): Promise<number> {
  const admin = getSupabaseAdminClient();

  const [{ data: complaint, error: compErr }, { count: afterCount }] = await Promise.all([
    admin
      .from('complaints')
      .select('id, citizen_id, ward_id, title, department, latitude, longitude')
      .eq('id', complaintId)
      .maybeSingle(),
    admin
      .from('evidence')
      .select('id', { count: 'exact', head: true })
      .eq('complaint_id', complaintId)
      .eq('evidence_type', 'AFTER'),
  ]);

  if (compErr || !complaint) {
    return 0;
  }

  const { data: wardRow } = await admin
    .from('wards')
    .select('name')
    .eq('id', complaint.ward_id)
    .maybeSingle();

  const wardName = wardRow?.name ?? 'your ward';
  const repairRound = Math.max(1, afterCount ?? 1);
  const eligibleMap = await findEligibleNearbyCitizens(complaint);

  if (eligibleMap.size === 0) {
    return 0;
  }

  const dept = (complaint.department as Department | null) ?? null;
  const deptKn = dept ? DEPT_KN[dept] : 'ಪುರಸಭೆ';

  const rows = Array.from(eligibleMap.entries()).map(([userId, dist]) => {
    const distSuffixEn = dist !== null ? ` (${dist} m away)` : ` in ${wardName}`;
    const distSuffixKn = dist !== null ? ` (${dist} ಮೀ. ದೂರದಲ್ಲಿ)` : ` (${wardName})`;

    return {
      user_id: userId,
      complaint_id: complaint.id,
      notification_type: 'NEARBY_REPAIR_READY' as const,
      repair_round: repairRound,
      title: `Nearby repair completed${distSuffixEn}`,
      message: `"${complaint.title}" has been repaired and awaits independent confirmation. Inspect BEFORE/AFTER photos and confirm or dispute.`,
      title_kn: `ಹತ್ತಿರದ ದುರಸ್ತಿ ಪೂರ್ಣಗೊಂಡಿದೆ${distSuffixKn}`,
      message_kn: `"${complaint.title}" (${deptKn}) ದುರಸ್ತಿ ಪೂರ್ಣಗೊಂಡಿದೆ. ದಯವಿಟ್ಟು ಮೊದಲು/ನಂತರ ಫೋಟೋಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ದೃಢೀಕರಿಸಿ ಅಥವಾ ಆಕ್ಷೇಪಿಸಿ.`,
      distance_meters: dist,
    };
  });

  const { error: upsertErr } = await admin
    .from('citizen_notifications')
    .upsert(rows, {
      onConflict: 'user_id,complaint_id,notification_type,repair_round',
      ignoreDuplicates: true,
    });

  if (upsertErr) {
    console.warn('[notifications] Failed notifying nearby citizens:', upsertErr.message);
    return 0;
  }

  return rows.length;
}
