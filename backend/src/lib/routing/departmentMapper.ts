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
 * (e.g. automated non-AI Vitest runs).
 */
export function inferCategoryFromText(text: string): {
  category: ComplaintCategory | 'UNCERTAIN';
  confidence: number;
} {
  const lower = text.toLowerCase();
  if (/(drain|drainage|sewage|water|manhole|gutter|flood|pipe|culvert|overflow)/.test(lower)) {
    return { category: 'DRAINAGE', confidence: 85 };
  }
  if (/(streetlight|street\s*light|lamp|electric|pole|wire|spark|transformer|dark)/.test(lower)) {
    return { category: 'STREETLIGHT', confidence: 85 };
  }
  if (/(footpath|sidewalk|pavement|walkway|pedestrian|curb|railing|bench)/.test(lower)) {
    return { category: 'FOOTPATH', confidence: 85 };
  }
  if (/(pothole|asphalt|road|crack|tarmac|highway|carriageway|speed\s*breaker)/.test(lower)) {
    return { category: 'ROAD', confidence: 85 };
  }
  return { category: 'UNCERTAIN', confidence: 35 };
}
