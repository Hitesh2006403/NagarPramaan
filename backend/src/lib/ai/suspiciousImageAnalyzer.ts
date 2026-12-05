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
  verdict: 'AUTHENTIC' | 'SUSPICIOUS' | 'FAKE';
  isFake: boolean;
  isCivicIssue: boolean;
  suspicious: boolean;
  confidence: number;
  summary: string;
  flags: string[];
  model: string;
}

/**
 * Pluggable interface for future AI suspicious-image analysis.
 * Keeps missing GPS or location mismatches separate from AI visual manipulation checks.
 */
export interface SuspiciousImageAnalyzer {
  analyze(input: SuspiciousImageAnalysisInput): Promise<SuspiciousImageAnalysisOutput>;
}

/**
 * Gemini Vision implementation of SuspiciousImageAnalyzer.
 */
export class GeminiSuspiciousImageAnalyzer implements SuspiciousImageAnalyzer {
  async analyze(input: SuspiciousImageAnalysisInput): Promise<SuspiciousImageAnalysisOutput> {
    const { result, model } = await detectFakeEvidenceWithGemini(input);
    const isFake = result.fake_detected || result.verdict === 'FAKE';
    const isCivicIssue =
      result.is_civic_issue && !result.flags.includes('OFF_TOPIC_SCENE');
    return {
      verdict: result.verdict,
      isFake,
      isCivicIssue,
      suspicious:
        isFake || !isCivicIssue || result.verdict !== 'AUTHENTIC' || result.flags.length > 0,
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
