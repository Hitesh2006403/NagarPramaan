import { detectFakeEvidenceWithGemini } from '../gemini/detectFakeEvidence';

export interface SuspiciousImageAnalysisInput {
  imageBytes: Buffer;
  mimeType: string;
  evidenceType: 'REPORT' | 'BEFORE' | 'AFTER' | 'SCAN';
  category?: string;
  submittedLat: number | null;
  submittedLng: number | null;
  gpsAccuracy: number | null;
  capturedAtIso: string;
}

export interface SuspiciousImageAnalysisOutput {
  suspicious: boolean;
  confidence: number;
  summary: string;
  flags: string[];
  model: string;
}

/**
 * Pluggable interface for future AI suspicious-image analysis.
 * Kept strictly advisory and decoupled from primary deterministic upload verification
 * so missing GPS data or location mismatches never automatically label an image as fake.
 */
export interface SuspiciousImageAnalyzer {
  analyze(input: SuspiciousImageAnalysisInput): Promise<SuspiciousImageAnalysisOutput>;
}

/**
 * Gemini Vision implementation of SuspiciousImageAnalyzer (for explicit on-demand
 * or asynchronous future review pipelines).
 */
export class GeminiSuspiciousImageAnalyzer implements SuspiciousImageAnalyzer {
  async analyze(input: SuspiciousImageAnalysisInput): Promise<SuspiciousImageAnalysisOutput> {
    const { result, model } = await detectFakeEvidenceWithGemini(input);
    return {
      suspicious: result.verdict !== 'AUTHENTIC' || result.flags.length > 0,
      confidence: result.confidence,
      summary: result.summary,
      flags: result.flags,
      model,
    };
  }
}

export function getSuspiciousImageAnalyzer(): SuspiciousImageAnalyzer {
  return new GeminiSuspiciousImageAnalyzer();
}
