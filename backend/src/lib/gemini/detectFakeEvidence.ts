import { z } from 'zod';
import { getEnv } from '../../config/env';

export const GeminiFakeDetectionSchema = z.object({
  verdict: z.enum(['AUTHENTIC', 'SUSPICIOUS', 'FAKE']),
  fake_detected: z.boolean(),
  confidence: z.number().min(0).max(100),
  summary: z.string().trim().min(1),
  flags: z.array(
    z.enum([
      'FAKE_GPS_OVERLAY',
      'SCREEN_RECAPTURE',
      'SCREENSHOT_UI',
      'AI_GENERATED',
      'DIGITAL_MANIPULATION',
      'STOCK_WATERMARK',
      'GPS_OVERLAY_MISMATCH',
      'OFF_TOPIC_SCENE',
    ]),
  ),
  detected_overlay_text: z.string().nullable(),
});

export type GeminiFakeDetectionResult = z.infer<typeof GeminiFakeDetectionSchema>;

export interface DetectFakeEvidenceInput {
  imageBytes: Buffer;
  mimeType: string;
  evidenceType: 'REPORT' | 'BEFORE' | 'AFTER' | 'SCAN';
  category?: string;
  submittedLat: number | null;
  submittedLng: number | null;
  gpsAccuracy: number | null;
  capturedAtIso: string;
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    verdict: { type: 'STRING', enum: ['AUTHENTIC', 'SUSPICIOUS', 'FAKE'] },
    fake_detected: { type: 'BOOLEAN' },
    confidence: { type: 'INTEGER' },
    summary: { type: 'STRING' },
    flags: {
      type: 'ARRAY',
      items: {
        type: 'STRING',
        enum: [
          'FAKE_GPS_OVERLAY',
          'SCREEN_RECAPTURE',
          'SCREENSHOT_UI',
          'AI_GENERATED',
          'DIGITAL_MANIPULATION',
          'STOCK_WATERMARK',
          'GPS_OVERLAY_MISMATCH',
          'OFF_TOPIC_SCENE',
        ],
      },
    },
    detected_overlay_text: { type: 'STRING', nullable: true },
  },
  required: [
    'verdict',
    'fake_detected',
    'confidence',
    'summary',
    'flags',
    'detected_overlay_text',
  ],
};

function buildDetectorPrompt(input: DetectFakeEvidenceInput): string {
  const gpsLine =
    input.submittedLat !== null && input.submittedLng !== null
      ? `${input.submittedLat.toFixed(5)}, ${input.submittedLng.toFixed(5)} (±${input.gpsAccuracy ?? 'unknown'} m)`
      : 'NO LIVE GPS TELEMETRY SUBMITTED';

  return [
    'You are a forensic visual inspector for NagarPramaan civic infrastructure evidence.',
    'Analyze this uploaded image carefully to detect FAKE images, spoofed GPS geo-tag overlays, screen captures, or digital manipulation.',
    '',
    'Check specifically for ALL of the following:',
    '1. SCREEN_RECAPTURE: Photo taken of another phone, tablet, laptop, or monitor screen (visible LCD pixel grid, moire wave patterns, screen glare, device bezels, photo viewer UI).',
    '2. FAKE_GPS_OVERLAY: A pasted, edited, or third-party fake GPS watermark/stamp (such as "GPS Map Camera", edited coordinate text, mismatched font pixels, cut-out box, or TWO overlapping geo-tag stamps).',
    '3. GPS_OVERLAY_MISMATCH: Coordinates, city, or timestamp printed inside the image visibly disagree with the submitted live GPS telemetry below.',
    '4. SCREENSHOT_UI: Mobile/desktop screenshot containing OS status bar, battery/time icons, gallery UI, browser frame, WhatsApp framing, or crop handles.',
    '5. DIGITAL_MANIPULATION: Cloned/blurred/airbrushed road patches, pasted objects, Photoshop editing, or unnatural edge splicing.',
    '6. AI_GENERATED or STOCK_WATERMARK: Synthetic AI-rendered street/scene artifacts or stock-photo watermarks (Shutterstock, Getty, iStock, etc.).',
    '',
    'IMPORTANT RULE ABOUT LEGITIMATE APP GEO-TAG STAMP:',
    'Authentic live captures from the NagarPramaan camera may contain ONE single clean dark footer strip at the very bottom starting with "NAGARPRAMAAN LIVE GEO-TAG" showing the exact submitted coordinates.',
    'Do NOT flag that standardized NagarPramaan bottom strip by itself if it matches the submitted coordinates and the scene above it is a genuine direct camera photo.',
    'DO flag as FAKE if there is any screen bezel/moire, any extra third-party "GPS Map Camera" / custom pasted geo-tag box, edited coordinates, screenshot UI, or AI-generated image.',
    '',
    `Submission type: ${input.evidenceType}`,
    ...(input.category ? [`Expected civic category: ${input.category}`] : []),
    `Submitted live GPS coordinates: ${gpsLine}`,
    `Submitted capture time (UTC): ${input.capturedAtIso}`,
    '',
    'Return strict JSON matching the schema. Keep confidence between 0 and 100 and provide a concise plain-English summary explaining why the image is authentic, suspicious, or fake.',
  ].join('\n');
}

/**
 * Runs Gemini Vision forensic inspection to detect fake GPS overlays,
 * screen-of-screen recaptures, screenshots, AI generation, and manipulation.
 */
export async function detectFakeEvidenceWithGemini(
  input: DetectFakeEvidenceInput,
): Promise<{ result: GeminiFakeDetectionResult; model: string }> {
  if (typeof window !== 'undefined') {
    throw new Error('GEMINI_API_KEY must never be used in browser code');
  }

  const env = getEnv();
  const apiKey = (process.env.GEMINI_API_KEY ?? env.GEMINI_API_KEY ?? '').trim();
  const model = (process.env.GEMINI_MODEL ?? env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite').trim();

  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: buildDetectorPrompt(input) },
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
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
    });
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Gemini HTTP ${response.status}: ${errText.slice(0, 240)}`);
  }

  const body = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };

  const text = body?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Gemini detector returned empty response');
  }

  const parsed = GeminiFakeDetectionSchema.parse(JSON.parse(text));
  return { result: parsed, model };
}
