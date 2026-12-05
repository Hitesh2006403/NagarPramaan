import type { ComplaintCategory, Department } from '../../../types/enums';

export const CATEGORY_TO_DEPARTMENT: Record<ComplaintCategory, Exclude<Department, 'MANUAL_REVIEW'>> = {
  ROAD: 'PWD',
  DRAINAGE: 'BWSSB',
  STREETLIGHT: 'ELECTRICAL',
  FOOTPATH: 'MUNICIPAL',
};

export interface DepartmentAssignmentResult {
  department: Department;
  needsManualReview: boolean;
  reason: string;
}

/**
 * Deterministic civic department routing:
 * - Road damage, potholes & road maintenance -> PWD
 * - Drainage, sewage & water-related issues -> BWSSB
 * - Streetlights, electrical poles & electrical faults -> ELECTRICAL
 * - Footpaths & local public infrastructure -> MUNICIPAL
 * Uncertain predictions route to MANUAL_REVIEW instead of guessing.
 */
export function resolveDepartmentFromCategory(input: {
  category: ComplaintCategory | 'UNCERTAIN' | null;
  confidence: number;
  wardUncertain?: boolean;
  minConfidence?: number;
}): DepartmentAssignmentResult {
  const threshold = input.minConfidence ?? 60;

  if (!input.category || input.category === 'UNCERTAIN' || input.confidence < threshold) {
    return {
      department: 'MANUAL_REVIEW',
      needsManualReview: true,
      reason:
        input.category === 'UNCERTAIN' || !input.category
          ? 'AI image classification was uncertain; routed for manual officer review.'
          : `AI classification confidence (${input.confidence}%) below threshold (${threshold}%); routed for manual review.`,
    };
  }

  if (input.wardUncertain) {
    return {
      department: 'MANUAL_REVIEW',
      needsManualReview: true,
      reason: `Ward geo-boundary match was uncertain for ${input.category}; routed for manual officer verification.`,
    };
  }

  const dept = CATEGORY_TO_DEPARTMENT[input.category];
  return {
    department: dept,
    needsManualReview: false,
    reason: `Mapped ${input.category} issue to ${dept}.`,
  };
}

/**
 * Lightweight keyword fallback used only when live Gemini classification is disabled
 * (e.g. automated non-AI Vitest runs) or when parsing Kannada/English transcripts offline.
 */
export function inferCategoryFromText(text: string): {
  category: ComplaintCategory | 'UNCERTAIN';
  confidence: number;
} {
  const lower = text.toLowerCase();
  // Match DRAINAGE / BWSSB before ROAD so flooded or leaking roads route accurately
  if (
    /(drain|drainage|sewage|water|manhole|gutter|flood|pipe|culvert|overflow|charandi|olacharandi|neeru|kolave|mori)/.test(
      lower,
    ) ||
    /(ಚರಂಡಿ|ಒಳಚರಂಡಿ|ನೀರು|ಕೊಳವೆ|ಮ್ಯಾನ್[‌\u200c]?ಹೋಲ್|ಮೋರಿ|ಕೊಳಚೆ|ಪ್ರವಾಹ|ಸೋರಿಕೆ)/.test(
      text,
    )
  ) {
    return { category: 'DRAINAGE', confidence: 85 };
  }
  if (
    /(streetlight|street\s*light|lamp|electric|pole|wire|spark|transformer|dark|deepa|vidyut|kamba|tanti|kattale)/.test(
      lower,
    ) ||
    /(ಬೀದಿ\s*ದೀಪ|ಬೀದಿದೀಪ|ದೀಪ|ವಿದ್ಯುತ್|ಕಂಬ|ತಂತಿ|ಲೈಟ್|ಕತ್ತಲೆ|ಟ್ರಾನ್ಸ್[‌\u200c]?ಫಾರ್ಮರ್|ಶಾರ್ಟ್)/.test(
      text,
    )
  ) {
    return { category: 'STREETLIGHT', confidence: 85 };
  }
  if (
    /(footpath|sidewalk|pavement|walkway|pedestrian|curb|railing|bench|padachari)/.test(
      lower,
    ) ||
    /(ಫುಟ್[‌\u200c]?ಪಾತ್|ಪಾದಚಾರಿ|ಕಾಲು\s*ದಾರಿ|ಬೆಂಚ್|ಕಲ್ಲಿನ\s*ಮಾರ್ಗ|ಟೈಲ್ಸ್)/.test(text)
  ) {
    return { category: 'FOOTPATH', confidence: 85 };
  }
  if (
    /(pothole|asphalt|road|crack|tarmac|highway|carriageway|speed\s*breaker|raste|gundi|dambaru|honda)/.test(
      lower,
    ) ||
    /(ರಸ್ತೆ|ಗುಂಡಿ|ಡಾಂಬರು|ಹೊಂಡ|ಹಂಪ್|ಮಾರ್ಗ|ಕಿತ್ತು|ಬಿರುಕು)/.test(text)
  ) {
    return { category: 'ROAD', confidence: 85 };
  }
  return { category: 'UNCERTAIN', confidence: 35 };
}
