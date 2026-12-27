import type { VercelRequest, VercelResponse } from '@vercel/node';
import { GoogleGenAI, Type } from '@google/genai';

export interface CoachRequestBody {
  fen: string;
  pgn?: string;
  lastMoveSan?: string;
  lastMoveFrom?: string;
  lastMoveTo?: string;
  playedBy?: 'w' | 'b';
  classification?: string;
  evalBefore?: string | number;
  evalAfter?: string | number;
  bestMoveSan?: string | null;
  pv?: string[];
  bestLineSan?: string[];
  isHint?: boolean;
  isBlunderIntercept?: boolean;
}

export interface CoachResponseBody {
  headline: string;
  explanation: string;
  tacticalTheme: string;
  keySquare: string;
  followUpTip: string;
}

const COACH_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    headline: {
      type: Type.STRING,
      description: 'Crisp 4-7 word coaching headline capturing the essence of the move, threat, or hint.',
    },
    explanation: {
      type: Type.STRING,
      description: 'Encouraging, practical explanation in 2-3 clear sentences grounded in the Stockfish evaluation and PV.',
    },
    tacticalTheme: {
      type: Type.STRING,
      description: 'Short 1-3 word chess theme (e.g., Hanging Piece, Fork, Pin, King Safety, Center Control, Back-Rank Threat).',
    },
    keySquare: {
      type: Type.STRING,
      description: 'Single most important algebraic square on the board (e.g., e4, d5, f7) or empty string if none.',
    },
    followUpTip: {
      type: Type.STRING,
      description: 'One concise actionable tip (max 18 words) for what to watch or aim for next.',
    },
  },
  required: ['headline', 'explanation', 'tacticalTheme', 'keySquare', 'followUpTip'],
};

const CHESS_COACH_SYSTEM_INSTRUCTION =
  'You are a friendly, precise chess coach. NEVER calculate raw tactics on your own; rely strictly on the Stockfish evaluation, best move, and principal variation provided in the prompt. Return ONLY valid JSON matching the requested schema.';

function sanitizeKeySquare(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().toLowerCase();
  return /^[a-h][1-8]$/.test(cleaned) ? cleaned : '';
}

function buildCoachPrompt(body: CoachRequestBody): string {
  const pvLine = (body.pv ?? body.bestLineSan ?? []).slice(0, 6).join(' ');
  const moveDesc = body.lastMoveSan
    ? `${body.playedBy === 'b' ? 'Black' : 'White'} played ${body.lastMoveSan}${
        body.lastMoveFrom && body.lastMoveTo ? ` (${body.lastMoveFrom}->${body.lastMoveTo})` : ''
      }.`
    : 'No move was just played; give a position hint.';

  const modeNote = body.isBlunderIntercept
    ? 'BLUNDER INTERCEPTION: The player just attempted a blunder. Clearly and encouragingly explain the immediate tactical threat or loss created by this move, citing the Stockfish best move and principal variation so they can decide whether to undo or confirm.'
    : body.isHint
      ? 'HINT MODE: Guide the player toward the Stockfish best move without giving a dry engine dump.'
      : 'MOVE REVIEW: Give concise, encouraging feedback on the move.';

  return [
    modeNote,
    `FEN: ${body.fen}`,
    body.pgn ? `PGN: ${body.pgn}` : '',
    moveDesc,
    body.classification ? `Move classification: ${body.classification}` : '',
    body.evalBefore !== undefined ? `Stockfish eval before: ${body.evalBefore}` : '',
    body.evalAfter !== undefined ? `Stockfish eval after: ${body.evalAfter}` : '',
    body.bestMoveSan ? `Stockfish best move: ${body.bestMoveSan}` : '',
    pvLine ? `Principal variation (PV): ${pvLine}` : '',
    'Return ONLY valid JSON matching the requested schema.',
  ]
    .filter(Boolean)
    .join('\n');
}

function isNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { status?: number; message?: string };
  if (e.status === 404) return true;
  if (typeof e.message === 'string' && /\b404\b|not found/i.test(e.message)) return true;
  return false;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
  }

  let body: CoachRequestBody | undefined;
  try {
    body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as CoachRequestBody;
  } catch {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }

  if (!body || typeof body.fen !== 'string' || !body.fen.trim()) {
    return res.status(400).json({ error: 'Missing required field: fen.' });
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = buildCoachPrompt(body);
    const config = {
      systemInstruction: CHESS_COACH_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: COACH_RESPONSE_SCHEMA,
      temperature: 0.4,
    };

    let response;
    try {
      response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config,
      });
    } catch (primaryErr) {
      if (!isNotFoundError(primaryErr)) throw primaryErr;
      response = await ai.models.generateContent({
        model: 'gemini-2.0-flash',
        contents: prompt,
        config,
      });
    }

    const text = response.text?.trim() ?? '';
    const parsed = JSON.parse(text) as Partial<CoachResponseBody>;

    const result: CoachResponseBody = {
      headline: parsed.headline?.trim() || 'Coach Insight',
      explanation: parsed.explanation?.trim() || 'Review the suggested Stockfish continuation carefully.',
      tacticalTheme: parsed.tacticalTheme?.trim() || 'Positional Play',
      keySquare: sanitizeKeySquare(parsed.keySquare),
      followUpTip: parsed.followUpTip?.trim() || 'Watch your opponent’s tactical replies.',
    };

    return res.status(200).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate AI Coach commentary.';
    return res.status(502).json({ error: message });
  }
}
