import { getEnv } from '../../config/env';
import type { ComplaintCategory, Department } from '../../../types/enums';
import {
  KannadaVoiceParseResponseSchema,
  type KannadaVoiceParseResponse,
} from '../../../types/api';
import {
  inferCategoryFromText,
  resolveDepartmentFromCategory,
} from '../routing/departmentMapper';

const VOICE_PARSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    original_transcript: { type: 'STRING' },
    detected_language: { type: 'STRING', enum: ['kn', 'en', 'mixed'] },
    title_kn: { type: 'STRING' },
    title_en: { type: 'STRING' },
    description_kn: { type: 'STRING' },
    description_en: { type: 'STRING' },
    category: {
      type: 'STRING',
      enum: ['ROAD', 'DRAINAGE', 'FOOTPATH', 'STREETLIGHT', 'UNCERTAIN'],
    },
    confidence: { type: 'INTEGER' },
    extracted_landmark: { type: 'STRING' },
    spoken_confirmation_kn: { type: 'STRING' },
    spoken_confirmation_en: { type: 'STRING' },
    reasoning: { type: 'STRING' },
  },
  required: [
    'original_transcript',
    'detected_language',
    'title_kn',
    'title_en',
    'description_kn',
    'description_en',
    'category',
    'confidence',
    'spoken_confirmation_kn',
    'spoken_confirmation_en',
    'reasoning',
  ],
};

const KANNADA_DEPT_NAMES: Record<Department, string> = {
  PWD: 'ಲೋಕೋಪಯೋಗಿ ಇಲಾಖೆ (PWD)',
  BWSSB: 'ಜಲಮಂಡಳಿ (BWSSB)',
  ELECTRICAL: 'ವಿದ್ಯುತ್ ಇಲಾಖೆ',
  MUNICIPAL: 'ಸ್ಥಳೀಯ ಪುರಸಭೆ',
  MANUAL_REVIEW: 'ವಾರ್ಡ್ ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ',
};

const KANNADA_CATEGORY_TITLES: Record<ComplaintCategory | 'UNCERTAIN', { kn: string; en: string }> = {
  ROAD: {
    kn: 'ರಸ್ತೆ ಹಾನಿ / ಗುಂಡಿ ದೂರು',
    en: 'Road Damage & Pothole Report',
  },
  DRAINAGE: {
    kn: 'ಚರಂಡಿ / ನೀರು ಸೋರಿಕೆ ದೂರು',
    en: 'Drainage & Water Overflow Report',
  },
  STREETLIGHT: {
    kn: 'ಬೀದಿ ದೀಪ / ವಿದ್ಯುತ್ ಸಮಸ್ಯೆ',
    en: 'Streetlight & Electrical Fault Report',
  },
  FOOTPATH: {
    kn: 'ಪಾದಚಾರಿ ಮಾರ್ಗ ದುರಸ್ತಿ ದೂರು',
    en: 'Footpath & Pedestrian Infrastructure Report',
  },
  UNCERTAIN: {
    kn: 'ಸಾರ್ವಜನಿಕ ಮೂಲಸೌಕರ್ಯ ದೂರು',
    en: 'Civic Infrastructure Issue Report',
  },
};

function detectLanguage(text: string): 'kn' | 'en' | 'mixed' {
  const hasKn = /[\u0C80-\u0CFF]/.test(text);
  const hasEn = /[A-Za-z]/.test(text);
  if (hasKn && hasEn) return 'mixed';
  if (hasKn) return 'kn';
  return 'en';
}

function extractLandmark(text: string): string | null {
  const knMatch = text.match(/([^\s,.]+(?:\s+[^\s,.]+)?)\s+(?:ಹತ್ತಿರ|ಬಳಿ|ಸಮೀಪ|ಮುಂದೆ|ಹಿಂದೆ)/);
  if (knMatch?.[1]) {
    return knMatch[1].trim();
  }
  const enMatch = text.match(/(?:near|outside|beside|opp(?:osite)?|at)\s+([A-Za-z0-9\s'-]{3,40})/i);
  if (enMatch?.[1]) {
    return enMatch[1].trim();
  }
  return null;
}

function deterministicFallbackParse(transcript: string): KannadaVoiceParseResponse {
  const clean = transcript.trim();
  const inferred = inferCategoryFromText(clean);
  const routing = resolveDepartmentFromCategory({
    category: inferred.category,
    confidence: inferred.confidence,
  });

  const landmark = extractLandmark(clean);
  const baseTitles = KANNADA_CATEGORY_TITLES[inferred.category];
  const detectedLang = detectLanguage(clean);

  const titleKn = landmark ? `${landmark} ಬಳಿ ${baseTitles.kn}` : baseTitles.kn;
  const titleEn = landmark ? `${baseTitles.en} near ${landmark}` : baseTitles.en;
  const descKn = `${clean}${clean.endsWith('.') || clean.endsWith('।') ? '' : '.'} (ಧ್ವನಿ ದೂರಿನಿಂದ ರಚಿಸಲಾಗಿದೆ)`;
  const descEn =
    detectedLang === 'en'
      ? clean
      : `${baseTitles.en}${landmark ? ` near ${landmark}` : ''}. Spoken report: "${clean}"`;

  const deptKn = KANNADA_DEPT_NAMES[routing.department];
  const spokenConfirmationKn = `ನಿಮ್ಮ ದೂರನ್ನು "${titleKn}" ಎಂದು ದಾಖಲಿಸಲು ಸಿದ್ಧಪಡಿಸಲಾಗಿದೆ. ಸಂಬಂಧಿತ ಇಲಾಖೆ: ${deptKn}.`;
  const spokenConfirmationEn = `Prepared structured complaint "${titleEn}" routed to ${routing.department}.`;

  return {
    original_transcript: clean,
    detected_language: detectedLang,
    title_kn: titleKn.slice(0, 120),
    title_en: titleEn.slice(0, 120),
    description_kn: descKn.slice(0, 1000),
    description_en: descEn.slice(0, 1000),
    category: inferred.category,
    suggested_department: routing.department,
    confidence: inferred.confidence,
    extracted_landmark: landmark,
    spoken_confirmation_kn: spokenConfirmationKn,
    spoken_confirmation_en: spokenConfirmationEn,
    reasoning: routing.reason,
  };
}

export interface ParseKannadaVoiceInput {
  transcript?: string;
  audioBase64?: string;
  mimeType?: string;
  useAi: boolean;
}

/**
 * Converts spoken Kannada (live audio or transcript text, including Kanglish/mixed speech)
 * into a bilingual structured civic complaint record + Kannada voice read-back summary.
 */
export async function parseKannadaVoiceComplaint(
  input: ParseKannadaVoiceInput,
): Promise<KannadaVoiceParseResponse> {
  const cleanTranscript = (input.transcript ?? '').trim();

  if (!input.useAi) {
    if (!cleanTranscript) {
      return deterministicFallbackParse('Audio complaint recorded');
    }
    return deterministicFallbackParse(cleanTranscript);
  }

  const env = getEnv();
  const apiKey = (process.env.GEMINI_API_KEY ?? env.GEMINI_API_KEY ?? '').trim();
  const model = (process.env.GEMINI_MODEL ?? env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite').trim();

  if (!apiKey) {
    if (!cleanTranscript) {
      throw new Error('Speech transcription requires GEMINI_API_KEY when live transcript is empty.');
    }
    return deterministicFallbackParse(cleanTranscript);
  }

  const prompt = [
    'You are the NagarPramaan bilingual Kannada-English municipal grievance intake assistant.',
    'The citizen has spoken a civic infrastructure complaint in Kannada (or Kannada mixed with English/Kanglish).',
    'Task:',
    '1. Extract the exact transcript (in Kannada script if spoken in Kannada, or exact input transcript if text was supplied).',
    '2. Structure it into a concise short title (<= 90 chars) and clear formal description (<= 400 chars) in BOTH Kannada (`title_kn`, `description_kn`) AND English (`title_en`, `description_en`).',
    '3. Classify the civic category into EXACTLY one of: ROAD, DRAINAGE, FOOTPATH, STREETLIGHT, or UNCERTAIN.',
    '   - ROAD: potholes, road damage, asphalt cracks, mud/blocked carriageway.',
    '   - DRAINAGE: sewage overflow, clogged drains, leaking water pipes, open manholes.',
    '   - STREETLIGHT: broken streetlights, electric poles, sparks, hanging wires.',
    '   - FOOTPATH: damaged sidewalks, broken pedestrian slabs, municipal benches/railings.',
    '4. Extract any mentioned street/bus stop/area landmark (`extracted_landmark`, empty string if none).',
    '5. Generate a polite, clear 1-sentence voice confirmation in Kannada (`spoken_confirmation_kn`) and English (`spoken_confirmation_en`) naming the detected issue category.',
    cleanTranscript ? `Citizen transcript: "${cleanTranscript.slice(0, 1500)}"` : 'Listen to the attached audio recording and transcribe + structure it.',
  ].join('\n');

  const parts: Array<Record<string, unknown>> = [{ text: prompt }];
  if (input.audioBase64 && input.audioBase64.trim().length > 0) {
    const cleanB64 = input.audioBase64.replace(/^data:[^;]+;base64,/, '');
    parts.push({
      inline_data: {
        mime_type: input.mimeType || 'audio/webm',
        data: cleanB64,
      },
    });
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const bodyPayload = JSON.stringify({
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: VOICE_PARSE_SCHEMA,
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
        body: bodyPayload,
      });

      if (!response.ok) {
        if ((response.status >= 500 || response.status === 429) && attempt === 0) {
          continue;
        }
        break;
      }

      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      const rawJson = JSON.parse(rawText) as Record<string, unknown>;
      const cat = String(rawJson.category ?? 'UNCERTAIN').toUpperCase() as
        | ComplaintCategory
        | 'UNCERTAIN';
      const conf = Number(rawJson.confidence ?? 70);
      const routing = resolveDepartmentFromCategory({
        category: ['ROAD', 'DRAINAGE', 'FOOTPATH', 'STREETLIGHT'].includes(cat)
          ? (cat as ComplaintCategory)
          : 'UNCERTAIN',
        confidence: Number.isFinite(conf) ? conf : 70,
      });

      const landmarkRaw =
        typeof rawJson.extracted_landmark === 'string' && rawJson.extracted_landmark.trim()
          ? rawJson.extracted_landmark.trim()
          : null;

      return KannadaVoiceParseResponseSchema.parse({
        original_transcript: String(rawJson.original_transcript || cleanTranscript || 'Spoken Kannada report').trim(),
        detected_language:
          rawJson.detected_language === 'en' || rawJson.detected_language === 'mixed'
            ? rawJson.detected_language
            : 'kn',
        title_kn: String(rawJson.title_kn || cleanTranscript.slice(0, 90)).slice(0, 120),
        title_en: String(rawJson.title_en || cleanTranscript.slice(0, 90)).slice(0, 120),
        description_kn: String(rawJson.description_kn || cleanTranscript).slice(0, 1000),
        description_en: String(rawJson.description_en || cleanTranscript).slice(0, 1000),
        category: ['ROAD', 'DRAINAGE', 'FOOTPATH', 'STREETLIGHT'].includes(cat) ? cat : 'UNCERTAIN',
        suggested_department: routing.department,
        confidence: Math.max(0, Math.min(100, Math.round(Number.isFinite(conf) ? conf : 75))),
        extracted_landmark: landmarkRaw,
        spoken_confirmation_kn: String(
          rawJson.spoken_confirmation_kn ||
            `ನಿಮ್ಮ ದೂರನ್ನು ${KANNADA_DEPT_NAMES[routing.department]}ಗೆ ಸಿದ್ಧಪಡಿಸಲಾಗಿದೆ.`,
        ),
        spoken_confirmation_en: String(
          rawJson.spoken_confirmation_en ||
            `Structured complaint prepared for ${routing.department}.`,
        ),
        reasoning: String(rawJson.reasoning || routing.reason),
      });
    } catch {
      if (attempt === 0) continue;
    } finally {
      clearTimeout(timer);
    }
  }

  if (cleanTranscript) {
    return deterministicFallbackParse(cleanTranscript);
  }
  return deterministicFallbackParse('Audio complaint recorded');
}
