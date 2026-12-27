import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { Chess } from 'chess.js';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const COACH_MODEL = 'gemini-helium';

const COACH_INSIGHT_SCHEMA = {
  type: 'object',
  properties: {
    headline: {
      type: 'string',
      description: 'Crisp 4-7 word coaching headline capturing the essence of the move or hint.',
    },
    explanation: {
      type: 'string',
      description: 'Encouraging, practical explanation in 2-3 clear sentences focused on strategy or tactics.',
    },
    tacticalTheme: {
      type: 'string',
      description: 'Short 1-3 word chess theme (e.g., Center Control, Fork, Pin, King Safety, Development, Back-Rank Threat).',
    },
    keySquare: {
      type: 'string',
      description: 'Single most important algebraic square on the board (e.g., e4, d5, f7, g1) or empty string if none.',
    },
    followUpTip: {
      type: 'string',
      description: 'One concise actionable tip (max 18 words) for what to watch or aim for next.',
    },
  },
  required: ['headline', 'explanation', 'tacticalTheme', 'keySquare', 'followUpTip'],
};

const COACH_CHAT_SCHEMA = {
  type: 'object',
  properties: {
    answer: {
      type: 'string',
      description: 'Direct, encouraging chess coaching reply in 2-4 clear sentences grounded in the exact position.',
    },
    keySquare: {
      type: 'string',
      description: 'Most relevant algebraic square mentioned (e.g., d5, f7) or empty string if none.',
    },
    followUpTip: {
      type: 'string',
      description: 'Brief next-step practical idea (max 15 words).',
    },
  },
  required: ['answer', 'keySquare', 'followUpTip'],
};

function sanitizeKeySquare(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().toLowerCase();
  return /^[a-h][1-8]$/.test(cleaned) ? cleaned : '';
}

function getApiErrorPayload(err: unknown): { status: number; message: string } {
  const anyErr = err as { status?: number; message?: string; code?: string } | undefined;
  const rawMessage = anyErr?.message || 'Unexpected error contacting the AI Coach.';
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 503,
      message: 'GEMINI_API_KEY is not configured. Check the Secrets panel in AI Studio to enable AI Coach commentary.',
    };
  }
  if (rawMessage.includes('API_KEY_INVALID') || anyErr?.status === 400) {
    return {
      status: 400,
      message: 'The configured API key appears invalid. Please verify it in Settings > Secrets.',
    };
  }
  if (rawMessage.includes('PERMISSION_DENIED') || anyErr?.status === 403) {
    return {
      status: 403,
      message: 'API access was denied. Please check your key permissions in Settings > Secrets.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || anyErr?.status === 429) {
    return {
      status: 429,
      message: 'Coach rate limit reached. Please wait a moment and try again.',
    };
  }
  return {
    status: 502,
    message: rawMessage,
  };
}

const app = express();
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Structured AI Coach analysis / hint endpoint
app.post('/api/coach/analyze', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Check Settings > Secrets to enable AI coaching.',
      });
      return;
    }

    const {
      fen,
      pgn,
      lastMoveSan,
      lastMoveFrom,
      lastMoveTo,
      playedBy,
      classification,
      evalBefore,
      evalAfter,
      bestMoveSan,
      bestLineSan,
      isHint,
      sideToMove,
    } = req.body ?? {};

    if (typeof fen !== 'string' || !fen.trim()) {
      res.status(400).json({ error: 'A valid FEN position is required.' });
      return;
    }

    // Validate FEN on the server using chess.js so prompt stays accurate
    let board: Chess;
    try {
      board = new Chess(fen);
    } catch {
      res.status(400).json({ error: 'Invalid FEN string provided.' });
      return;
    }

    const turnLabel = board.turn() === 'w' ? 'White' : 'Black';
    const bestLineStr = Array.isArray(bestLineSan) ? bestLineSan.slice(0, 5).join(' ') : '';
    const checkStatus = board.isCheckmate()
      ? 'Checkmate!'
      : board.isCheck()
        ? `${turnLabel} is in check.`
        : board.isDraw()
          ? 'Drawn position.'
          : `${turnLabel} to move.`;

    const prompt = isHint
      ? [
          'Provide a helpful, encouraging hint without spoiling every detail blindly — name the strategic goal and nudge the player toward the key move/square.',
          `Current FEN: ${fen}`,
          `Status: ${checkStatus}`,
          `Recent PGN: ${typeof pgn === 'string' && pgn.trim() ? pgn.trim() : 'Starting position'}`,
          `Current evaluation: ${typeof evalAfter === 'string' ? evalAfter : '0.0'}`,
          bestMoveSan ? `Engine candidate move for ${turnLabel}: ${bestMoveSan}` : '',
          bestLineStr ? `Candidate line: ${bestLineStr}` : '',
          sideToMove ? `Player asking for hint: ${sideToMove === 'w' ? 'White' : 'Black'}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : [
          'Comment briefly and encouragingly on the latest chess move using the engine evaluation context.',
          `Current FEN (after move): ${fen}`,
          `Status: ${checkStatus}`,
          `Recent PGN: ${typeof pgn === 'string' && pgn.trim() ? pgn.trim() : 'Opening move'}`,
          lastMoveSan
            ? `Move just played by ${playedBy === 'b' ? 'Black' : 'White'}: ${lastMoveSan} (${lastMoveFrom || ''}→${lastMoveTo || ''})`
            : 'Starting position.',
          classification ? `Move classification: ${classification}` : '',
          evalBefore || evalAfter ? `Evaluation shift: ${evalBefore ?? '?'} → ${evalAfter ?? '?'}` : '',
          bestMoveSan ? `Engine preferred move before/now: ${bestMoveSan}` : '',
          bestLineStr ? `Suggested continuation: ${bestLineStr}` : '',
        ]
          .filter(Boolean)
          .join('\n');

    const interaction = await ai.interactions.create({
      model: COACH_MODEL,
      input: prompt,
      system_instruction:
        'You are Knightline, a warm, insightful chess coach speaking to an improving player. Never invent illegal moves. Only reference squares and themes directly consistent with the FEN and engine lines supplied. Keep explanations crisp (2-3 sentences), supportive, and practical. Return strictly matching JSON.',
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: COACH_INSIGHT_SCHEMA,
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'The AI Coach returned an empty response. Please try again.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.json({
      headline: String(parsed.headline || (isHint ? 'Look for the active idea' : 'Solid move choice')),
      explanation: String(parsed.explanation || 'Keep developing smoothly and watch your opponent’s threats.'),
      tacticalTheme: String(parsed.tacticalTheme || 'Positional Play'),
      keySquare: sanitizeKeySquare(parsed.keySquare),
      followUpTip: String(parsed.followUpTip || 'Scan checks, captures, and threats before moving.'),
    });
  } catch (err) {
    console.error('[coach/analyze error]', err);
    const { status, message } = getApiErrorPayload(err);
    res.status(status).json({ error: message });
  }
});

// Follow-up position chat endpoint
app.post('/api/coach/chat', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Check Settings > Secrets to enable AI coaching.',
      });
      return;
    }

    const { question, fen, pgn, evalDisplay, lastMoveSan, bestLineSan, history } = req.body ?? {};
    if (typeof question !== 'string' || !question.trim()) {
      res.status(400).json({ error: 'Please type a question for the coach.' });
      return;
    }
    if (typeof fen !== 'string' || !fen.trim()) {
      res.status(400).json({ error: 'Current board FEN is required.' });
      return;
    }

    let board: Chess;
    try {
      board = new Chess(fen);
    } catch {
      res.status(400).json({ error: 'Invalid FEN string provided.' });
      return;
    }

    const recentChat = Array.isArray(history)
      ? history
          .slice(-6)
          .map((m: { role?: string; text?: string }) => `${m.role === 'user' ? 'Student' : 'Coach'}: ${m.text ?? ''}`)
          .join('\n')
      : '';

    const contextBlock = [
      `FEN: ${fen}`,
      `Side to move: ${board.turn() === 'w' ? 'White' : 'Black'}`,
      `Evaluation: ${typeof evalDisplay === 'string' ? evalDisplay : '0.0'}`,
      lastMoveSan ? `Latest move: ${lastMoveSan}` : '',
      Array.isArray(bestLineSan) && bestLineSan.length > 0 ? `Top engine line: ${bestLineSan.slice(0, 5).join(' ')}` : '',
      `PGN: ${typeof pgn === 'string' && pgn.trim() ? pgn.trim() : 'Starting position'}`,
      recentChat ? `Recent conversation:\n${recentChat}` : '',
      `Student question: ${question.trim()}`,
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await ai.interactions.create({
      model: COACH_MODEL,
      input: contextBlock,
      system_instruction:
        'You are Knightline, a clear, encouraging chess coach answering a follow-up question about the exact current board position. Be concise (2-4 sentences), concrete, and avoid suggesting illegal moves. Ground your answer in the FEN and engine line provided.',
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: COACH_CHAT_SCHEMA,
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Empty reply from AI Coach. Please try again.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.json({
      answer: String(parsed.answer || 'Try reviewing candidate checks, captures, and forcing threats.'),
      keySquare: sanitizeKeySquare(parsed.keySquare),
      followUpTip: String(parsed.followUpTip || ''),
    });
  } catch (err) {
    console.error('[coach/chat error]', err);
    const { status, message } = getApiErrorPayload(err);
    res.status(status).json({ error: message });
  }
});

// ============================================================
// Online Room WebSocket Server (Server-Authoritative Chess)
// ============================================================
interface ClientConn {
  ws: WebSocket;
  clientId: string;
  role: 'w' | 'b' | 'spectator';
}

interface ChessRoom {
  code: string;
  game: Chess;
  whiteClientId: string | null;
  blackClientId: string | null;
  clients: Map<string, ClientConn>;
  resignedBy: 'w' | 'b' | null;
  lastMove: { from: string; to: string; san: string } | null;
  cleanupTimer: NodeJS.Timeout | null;
}

const rooms = new Map<string, ChessRoom>();
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function serializeRoomState(room: ChessRoom) {
  let whiteConnected = false;
  let blackConnected = false;
  let spectatorCount = 0;
  for (const conn of room.clients.values()) {
    if (conn.ws.readyState === WebSocket.OPEN) {
      if (conn.role === 'w') whiteConnected = true;
      else if (conn.role === 'b') blackConnected = true;
      else spectatorCount += 1;
    }
  }

  return {
    code: room.code,
    fen: room.game.fen(),
    pgn: room.game.pgn(),
    history: room.game.history({ verbose: true }),
    lastMove: room.lastMove,
    resignedBy: room.resignedBy,
    whiteConnected,
    blackConnected,
    spectatorCount,
  };
}

function broadcastRoom(room: ChessRoom, event: string, extra?: Record<string, unknown>) {
  const state = serializeRoomState(room);
  for (const conn of room.clients.values()) {
    if (conn.ws.readyState === WebSocket.OPEN) {
      conn.ws.send(
        JSON.stringify({
          type: event,
          room: state,
          assignedColor: conn.role,
          ...extra,
        }),
      );
    }
  }
}

function detachClientFromRoom(clientId: string, currentCode: string | null) {
  if (!currentCode) return;
  const room = rooms.get(currentCode);
  if (!room) return;
  room.clients.delete(clientId);
  if (room.clients.size === 0) {
    if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
    room.cleanupTimer = setTimeout(() => {
      if (room.clients.size === 0) {
        rooms.delete(currentCode);
      }
    }, 10 * 60 * 1000);
  } else {
    broadcastRoom(room, 'room:state');
  }
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  let boundClientId = `c_${Math.random().toString(36).slice(2, 10)}`;
  let currentRoomCode: string | null = null;

  ws.on('message', (raw) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      ws.send(JSON.stringify({ type: 'room:error', error: 'Malformed message.' }));
      return;
    }

    const type = typeof msg.type === 'string' ? msg.type : '';
    if (typeof msg.clientId === 'string' && msg.clientId.trim().length >= 4) {
      boundClientId = msg.clientId.trim().slice(0, 48);
    }

    if (type === 'room:create') {
      detachClientFromRoom(boundClientId, currentRoomCode);
      const code = generateRoomCode();
      const preferredColor: 'w' | 'b' = msg.color === 'b' ? 'b' : 'w';
      const room: ChessRoom = {
        code,
        game: new Chess(),
        whiteClientId: preferredColor === 'w' ? boundClientId : null,
        blackClientId: preferredColor === 'b' ? boundClientId : null,
        clients: new Map(),
        resignedBy: null,
        lastMove: null,
        cleanupTimer: null,
      };
      room.clients.set(boundClientId, { ws, clientId: boundClientId, role: preferredColor });
      rooms.set(code, room);
      currentRoomCode = code;
      broadcastRoom(room, 'room:state');
      return;
    }

    if (type === 'room:join') {
      const code = typeof msg.roomCode === 'string' ? msg.roomCode.trim().toUpperCase() : '';
      const room = rooms.get(code);
      if (!room) {
        ws.send(JSON.stringify({ type: 'room:error', error: `Room "${code}" not found. Check the code or create a new room.` }));
        return;
      }

      if (room.cleanupTimer) {
        clearTimeout(room.cleanupTimer);
        room.cleanupTimer = null;
      }

      if (currentRoomCode && currentRoomCode !== code) {
        detachClientFromRoom(boundClientId, currentRoomCode);
      }

      let role: 'w' | 'b' | 'spectator' = 'spectator';
      if (room.whiteClientId === boundClientId) {
        role = 'w';
      } else if (room.blackClientId === boundClientId) {
        role = 'b';
      } else if (!room.whiteClientId) {
        room.whiteClientId = boundClientId;
        role = 'w';
      } else if (!room.blackClientId) {
        room.blackClientId = boundClientId;
        role = 'b';
      }

      room.clients.set(boundClientId, { ws, clientId: boundClientId, role });
      currentRoomCode = code;
      broadcastRoom(room, 'room:state');
      return;
    }

    if (type === 'room:move') {
      if (!currentRoomCode) {
        ws.send(JSON.stringify({ type: 'room:error', error: 'Not currently inside a room.' }));
        return;
      }
      const room = rooms.get(currentRoomCode);
      if (!room) {
        ws.send(JSON.stringify({ type: 'room:error', error: 'Room expired.' }));
        return;
      }
      const conn = room.clients.get(boundClientId);
      if (!conn || conn.role === 'spectator') {
        ws.send(JSON.stringify({ type: 'room:error', error: 'Spectators cannot make moves.' }));
        return;
      }
      if (room.resignedBy || room.game.isGameOver()) {
        ws.send(JSON.stringify({ type: 'room:error', error: 'Game is already over.' }));
        return;
      }
      if (room.game.turn() !== conn.role) {
        ws.send(JSON.stringify({ type: 'room:error', error: 'It is not your turn.' }));
        return;
      }

      const from = typeof msg.from === 'string' ? msg.from : '';
      const to = typeof msg.to === 'string' ? msg.to : '';
      const promotion = typeof msg.promotion === 'string' ? msg.promotion : undefined;

      try {
        const move = room.game.move({ from, to, promotion });
        if (!move) {
          ws.send(JSON.stringify({ type: 'room:error', error: 'Illegal move.' }));
          return;
        }
        room.lastMove = { from: move.from, to: move.to, san: move.san };
        broadcastRoom(room, 'room:moved', { move });
      } catch {
        ws.send(JSON.stringify({ type: 'room:error', error: 'Invalid move request.' }));
      }
      return;
    }

    if (type === 'room:reset') {
      if (!currentRoomCode) return;
      const room = rooms.get(currentRoomCode);
      if (!room) return;
      const conn = room.clients.get(boundClientId);
      if (!conn || conn.role === 'spectator') return;
      room.game = new Chess();
      room.resignedBy = null;
      room.lastMove = null;
      // Swap colors on rematch for fairness
      const prevWhite = room.whiteClientId;
      room.whiteClientId = room.blackClientId;
      room.blackClientId = prevWhite;
      for (const c of room.clients.values()) {
        if (c.clientId === room.whiteClientId) c.role = 'w';
        else if (c.clientId === room.blackClientId) c.role = 'b';
        else c.role = 'spectator';
      }
      broadcastRoom(room, 'room:state');
      return;
    }

    if (type === 'room:resign') {
      if (!currentRoomCode) return;
      const room = rooms.get(currentRoomCode);
      if (!room) return;
      const conn = room.clients.get(boundClientId);
      if (!conn || conn.role === 'spectator') return;
      if (!room.resignedBy && !room.game.isGameOver()) {
        room.resignedBy = conn.role;
        broadcastRoom(room, 'room:state');
      }
      return;
    }

    if (type === 'room:leave') {
      detachClientFromRoom(boundClientId, currentRoomCode);
      currentRoomCode = null;
      ws.send(JSON.stringify({ type: 'room:left' }));
    }
  });

  ws.on('close', () => {
    detachClientFromRoom(boundClientId, currentRoomCode);
    currentRoomCode = null;
  });
});

async function startServer() {
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Knightline server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
