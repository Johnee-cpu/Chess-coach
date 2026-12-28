import { GoogleGenAI, Type } from '@google/genai';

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

function sanitizeKeySquare(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().toLowerCase();
  return /^[a-h][1-8]$/.test(cleaned) ? cleaned : '';
}

function buildCoachPrompt(body) {
  const pvLine = (body.pv ?? body.bestLineSan ?? []).slice(0, 6).join(' ');
  const moveDesc = body.lastMoveSan
    ? `${body.playedBy === 'b' ? 'Black' : 'White'} played ${body.lastMoveSan}${
        body.lastMoveFrom && body.lastMoveTo ? ` (${body.lastMoveFrom}->${body.lastMoveTo})` : ''
      }.`
    : 'No move was just played; give a position hint.';

  const userQuestion = typeof body.userQuestion === 'string' ? body.userQuestion.trim() : '';
  const historyLines = Array.isArray(body.history)
    ? body.history
        .slice(-6)
        .filter((m) => m && typeof m.text === 'string' && m.text.trim())
        .map((m) => `${m.role === 'user' ? 'Student' : 'Coach'}: ${m.text.trim()}`)
        .join('\n')
    : '';

  const modeNote = userQuestion
    ? 'STUDENT Q&A: Answer the student’s question directly and concisely in 2-4 sentences, grounded in the Stockfish evaluation, best move, and principal variation provided.'
    : body.isBlunderIntercept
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
    historyLines ? `Recent conversation:\n${historyLines}` : '',
    userQuestion ? `Student question: ${userQuestion}` : '',
    'Return ONLY valid JSON matching the requested schema.',
  ]
    .filter(Boolean)
    .join('\n');
}

function isUnavailableError(err) {
  if (!err || typeof err !== 'object') return false;
  if (err.status === 503) return true;
  if (typeof err.message === 'string' && /\b503\b|unavailable|high demand/i.test(err.message)) return true;
  return false;
}

function isFallbackError(err) {
  if (!err || typeof err !== 'object') return false;
  if (err.status === 503 || err.status === 429 || err.status === 404) return true;
  if (
    typeof err.message === 'string' &&
    /\b(503|429|404)\b|not found|unavailable|high demand|rate limit|resource exhausted/i.test(err.message)
  ) {
    return true;
  }
  return false;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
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

  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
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
      thinkingConfig: { thinkingLevel: 'LOW' },
    };

    let response;
    try {
      response = await ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: prompt,
        config,
      });
    } catch (primaryErr) {
      if (!isFallbackError(primaryErr)) throw primaryErr;
      try {
        response = await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: prompt,
          config,
        });
      } catch (fallbackErr) {
        if (!isUnavailableError(fallbackErr)) throw fallbackErr;
        await new Promise((resolve) => setTimeout(resolve, 800));
        response = await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: prompt,
          config,
        });
      }
    }

    const text = response.text?.trim() ?? '';
    const parsed = JSON.parse(text);

    const result = {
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
