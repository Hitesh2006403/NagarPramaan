import { z } from 'zod';
import { getEnv } from '../../config/env';
import type { ComplaintCategory } from '../../../types/enums';
import { inferCategoryFromText } from '../routing/departmentMapper';

export const IssueClassificationSchema = z.object({
  category: z.enum(['ROAD', 'DRAINAGE', 'FOOTPATH', 'STREETLIGHT', 'UNCERTAIN']),
  confidence: z.number().min(0).max(100),
  reason: z.string().trim().min(1),
});

export type IssueClassificationResult = z.infer<typeof IssueClassificationSchema>;

const CLASSIFICATION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    category: {
      type: 'STRING',
      enum: ['ROAD', 'DRAINAGE', 'FOOTPATH', 'STREETLIGHT', 'UNCERTAIN'],
    },
    confidence: { type: 'INTEGER' },
    reason: { type: 'STRING' },
  },
  required: ['category', 'confidence', 'reason'],
};

export interface ClassifyIssueInput {
  imageBytes: Buffer;
  mimeType: string;
  title: string;
  description: string;
  fallbackCategory?: ComplaintCategory;
  useAi: boolean;
}

/**
 * Classifies a citizen complaint photo into ROAD, DRAINAGE, FOOTPATH, STREETLIGHT,
 * or UNCERTAIN using Gemini Vision (with deterministic fallback for non-AI tests).
 */
export async function classifyComplaintIssue(
  input: ClassifyIssueInput,
): Promise<IssueClassificationResult> {
  if (!input.useAi) {
    if (input.fallbackCategory) {
      return {
        category: input.fallbackCategory,
        confidence: 90,
        reason: `Submitted category ${input.fallbackCategory}.`,
      };
    }
    const inferred = inferCategoryFromText(`${input.title} ${input.description}`);
    return {
      category: inferred.category,
      confidence: inferred.confidence,
      reason:
        inferred.category === 'UNCERTAIN'
          ? 'Unable to infer civic issue category from description without AI.'
          : `Classified as ${inferred.category} from issue context.`,
    };
  }

  const env = getEnv();
  const apiKey = (process.env.GEMINI_API_KEY ?? env.GEMINI_API_KEY ?? '').trim();
  const model = (process.env.GEMINI_MODEL ?? env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite').trim();

  if (!apiKey) {
    return classifyComplaintIssue({ ...input, useAi: false });
  }

  const prompt = [
    'You are an automated municipal complaint triage classifier for Indian civic infrastructure.',
    'Analyze the uploaded photograph (and citizen context below) to classify the primary civic issue into ONE category:',
    '- ROAD: Road damage, potholes, broken asphalt, road craters, damaged carriageway.',
    '- DRAINAGE: Clogged drains, broken drain covers, sewage overflow, waterlogging, leaking water pipes, manholes.',
    '- STREETLIGHT: Broken/non-working streetlights, damaged electrical poles, exposed/hanging street wires, electrical junction faults.',
    '- FOOTPATH: Broken footpaths, damaged sidewalks/pavements, broken pedestrian tiles, local municipal benches/public structures.',
    '- UNCERTAIN: Image does not clearly belong to any of the four categories or is too ambiguous/dark to assign confidently (confidence < 60).',
    '',
    `Citizen title (untrusted hint): ${input.title.slice(0, 120)}`,
    `Citizen description (untrusted hint): ${input.description.slice(0, 300)}`,
    '',
    'Prioritize what is VISIBLY depicted in the photograph over the text hint. Return strict JSON.',
  ].join('\n');

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const payload = JSON.stringify({
    contents: [
      {
        role: 'user',
        parts: [
          { text: prompt },
          {
            inline_data: {
              mime_type: input.mimeType,
              data: input.imageBytes.toString('base64'),
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: CLASSIFICATION_SCHEMA,
    },
  });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: payload,
      });

      if (!response.ok) {
        if ((response.status >= 500 || response.status === 429) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 500));
          continue;
        }
        throw new Error(`Gemini HTTP ${response.status}`);
      }

      const body = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = body?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('Empty Gemini classification candidate');
      return IssueClassificationSchema.parse(JSON.parse(text));
    } catch (err) {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      console.warn(
        '[classifyIssue] Falling back to UNCERTAIN after Gemini error:',
        err instanceof Error ? err.message : err,
      );
      return {
        category: input.fallbackCategory ?? 'UNCERTAIN',
        confidence: input.fallbackCategory ? 65 : 25,
        reason: 'AI classifier temporarily unavailable; flagged for manual officer verification.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    category: 'UNCERTAIN',
    confidence: 0,
    reason: 'AI classification uncertain.',
  };
}
