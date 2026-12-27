import { Chess, type Move, type PieceSymbol } from 'chess.js';
import type { EngineLine, EngineScore, MoveClassification, PlayerColor } from '../types/chess';

/**
 * Clean evaluator interface so a Stockfish Web Worker (UCI over postMessage)
 * can be dropped in with minimal changes to hooks or UI components.
 */
export interface EvaluationOptions {
  depth?: number;
  maxTimeMs?: number;
  multiPv?: number;
}

export interface ChessEvaluator {
  readonly name: string;
  readonly isWorkerBacked: boolean;
  evaluatePosition(fen: string, options?: EvaluationOptions): Promise<EngineLine>;
  chooseBotMove(fen: string, elo: number): Promise<Move | null>;
  dispose(): void;
}

export const MATE_CP = 30000;

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Piece-Square Tables from White's perspective (rank 8 at index 0 .. rank 1 at index 7)
const PAWN_PST = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  12, 14, 22, 32, 32, 22, 14, 12,
  5, 6, 12, 28, 28, 12, 6, 5,
  0, 2, 4, 22, 22, 4, 2, 0,
  4, -4, -8, 2, 2, -8, -4, 4,
  4, 10, 10, -20, -20, 10, 10, 4,
  0, 0, 0, 0, 0, 0, 0, 0,
];

const KNIGHT_PST = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 0, 0, 0, -20, -40,
  -30, 0, 12, 16, 16, 12, 0, -30,
  -30, 6, 16, 22, 22, 16, 6, -30,
  -30, 0, 16, 22, 22, 16, 0, -30,
  -30, 6, 12, 16, 16, 12, 6, -30,
  -40, -20, 0, 6, 6, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
];

const BISHOP_PST = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 6, 10, 10, 6, 0, -10,
  -10, 6, 8, 12, 12, 8, 6, -10,
  -10, 0, 12, 12, 12, 12, 0, -10,
  -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 6, 0, 0, 0, 0, 6, -10,
  -20, -10, -10, -10, -10, -10, -10, -20,
];

const ROOK_PST = [
  0, 0, 0, 2, 2, 0, 0, 0,
  6, 12, 12, 12, 12, 12, 12, 6,
  -4, 0, 0, 0, 0, 0, 0, -4,
  -4, 0, 0, 0, 0, 0, 0, -4,
  -4, 0, 0, 0, 0, 0, 0, -4,
  -4, 0, 0, 0, 0, 0, 0, -4,
  -4, 0, 0, 0, 0, 0, 0, -4,
  0, 0, 2, 6, 6, 2, 0, 0,
];

const QUEEN_PST = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 5, 5, 5, 0, -10,
  -5, 0, 5, 5, 5, 5, 0, -5,
  0, 0, 5, 5, 5, 5, 0, -5,
  -10, 5, 5, 5, 5, 5, 0, -10,
  -10, 0, 5, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20,
];

const KING_MID_PST = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 32, 12, 0, 0, 12, 32, 20,
];

const KING_END_PST = [
  -50, -40, -30, -20, -20, -30, -40, -50,
  -30, -20, -10, 0, 0, -10, -20, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -30, 0, 0, 0, 0, -30, -30,
  -50, -30, -30, -30, -30, -30, -30, -50,
];

const PST_MAP: Record<PieceSymbol, number[]> = {
  p: PAWN_PST,
  n: KNIGHT_PST,
  b: BISHOP_PST,
  r: ROOK_PST,
  q: QUEEN_PST,
  k: KING_MID_PST,
};

export function formatScore(cp: number, mate: number | null): string {
  if (mate !== null) {
    if (mate === 0) return '0.0';
    return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  }
  const pawns = cp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
}

export function scoreToWhitePercent(score: EngineScore): number {
  if (score.mate !== null) {
    return score.mate > 0 ? 100 : 0;
  }
  // Smooth logistic curve mapping centipawns to 2%..98%
  const clamped = Math.max(-1000, Math.min(1000, score.cp));
  const pct = 50 + 48 * Math.tanh(clamped / 360);
  return Math.max(2, Math.min(98, pct));
}

function evaluateStaticWhitePerspective(game: Chess): number {
  if (game.isCheckmate()) {
    return game.turn() === 'w' ? -MATE_CP : MATE_CP;
  }
  if (game.isDraw()) {
    return 0;
  }

  const board = game.board();
  let whiteMaterial = 0;
  let blackMaterial = 0;
  let whiteBishops = 0;
  let blackBishops = 0;
  let whiteScore = 0;
  let blackScore = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      if (piece.type !== 'k') {
        if (piece.color === 'w') whiteMaterial += PIECE_VALUES[piece.type];
        else blackMaterial += PIECE_VALUES[piece.type];
      }
      if (piece.type === 'b') {
        if (piece.color === 'w') whiteBishops += 1;
        else blackBishops += 1;
      }
    }
  }

  const isEndgame = whiteMaterial + blackMaterial < 2600;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const base = PIECE_VALUES[piece.type];
      const idx = piece.color === 'w' ? r * 8 + c : (7 - r) * 8 + c;
      const table = piece.type === 'k' && isEndgame ? KING_END_PST : PST_MAP[piece.type];
      const positional = table[idx];
      if (piece.color === 'w') whiteScore += base + positional;
      else blackScore += base + positional;
    }
  }

  if (whiteBishops >= 2) whiteScore += 28;
  if (blackBishops >= 2) blackScore += 28;

  // Mild center-control and tempo bonus
  const centerBonus = game.turn() === 'w' ? 8 : -8;
  return whiteScore - blackScore + centerBonus;
}

function scoreMoveOrder(move: Move): number {
  let score = 0;
  if (move.captured) {
    score += 10 * PIECE_VALUES[move.captured] - PIECE_VALUES[move.piece];
  }
  if (move.promotion) {
    score += PIECE_VALUES[move.promotion];
  }
  if (move.san.includes('+')) {
    score += 65;
  }
  if (move.flags.includes('k') || move.flags.includes('q')) {
    score += 45;
  }
  return score;
}

function toUci(move: Move): string {
  return `${move.from}${move.to}${move.promotion ?? ''}`;
}

interface SearchResult {
  cp: number;
  pv: Move[];
}

function quiescence(game: Chess, alpha: number, beta: number, qDepth: number): number {
  const standPatRaw = evaluateStaticWhitePerspective(game);
  const standPat = game.turn() === 'w' ? standPatRaw : -standPatRaw;

  if (qDepth === 0 || game.isGameOver()) return standPat;
  if (standPat >= beta) return beta;
  if (alpha < standPat) alpha = standPat;

  const tacticalMoves = game
    .moves({ verbose: true })
    .filter((m) => Boolean(m.captured) || Boolean(m.promotion))
    .sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a));

  for (const move of tacticalMoves.slice(0, 10)) {
    game.move(move);
    const score = -quiescence(game, -beta, -alpha, qDepth - 1);
    game.undo();
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function negamax(
  game: Chess,
  depth: number,
  plyFromRoot: number,
  alpha: number,
  beta: number,
  deadlineMs: number,
): SearchResult {
  if (game.isCheckmate()) {
    // Prefer faster mates
    return { cp: -(MATE_CP - plyFromRoot * 10), pv: [] };
  }
  if (game.isDraw()) {
    return { cp: 0, pv: [] };
  }
  if (depth <= 0 || Date.now() > deadlineMs) {
    return { cp: quiescence(game, alpha, beta, 2), pv: [] };
  }

  const moves = game.moves({ verbose: true });
  moves.sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a));

  let bestScore = -Infinity;
  let bestPv: Move[] = [];

  for (const move of moves) {
    game.move(move);
    const child = negamax(game, depth - 1, plyFromRoot + 1, -beta, -alpha, deadlineMs);
    game.undo();

    const score = -child.cp;
    if (score > bestScore) {
      bestScore = score;
      bestPv = [move, ...child.pv];
    }
    if (score > alpha) {
      alpha = score;
    }
    if (alpha >= beta) {
      break;
    }
  }

  return { cp: bestScore === -Infinity ? 0 : bestScore, pv: bestPv };
}

function cpToMate(whiteCp: number): number | null {
  if (Math.abs(whiteCp) < MATE_CP - 500) return null;
  const plies = Math.max(1, Math.round((MATE_CP - Math.abs(whiteCp)) / 10));
  const fullMoves = Math.max(1, Math.ceil(plies / 2));
  return whiteCp > 0 ? fullMoves : -fullMoves;
}

export class LocalAlphaBetaEvaluator implements ChessEvaluator {
  readonly name = 'Local Tactical Engine';
  readonly isWorkerBacked = false;

  async evaluatePosition(fen: string, options?: EvaluationOptions): Promise<EngineLine> {
    const game = new Chess(fen);
    if (game.isGameOver()) {
      const staticCp = evaluateStaticWhitePerspective(game);
      const mate = game.isCheckmate() ? (game.turn() === 'w' ? -1 : 1) : null;
      return {
        score: {
          cp: staticCp,
          mate,
          display: mate !== null ? (game.turn() === 'w' ? '0-1' : '1-0') : '0.0',
        },
        bestMoveUci: null,
        bestMoveSan: null,
        pvSan: [],
        pvUci: [],
        depth: 0,
      };
    }

    const legalCount = game.moves().length;
    const requestedDepth = options?.depth ?? (legalCount <= 22 ? 3 : 2);
    const maxTimeMs = options?.maxTimeMs ?? 380;
    const deadlineMs = Date.now() + maxTimeMs;

    const result = negamax(game, requestedDepth, 0, -MATE_CP - 100, MATE_CP + 100, deadlineMs);
    const whiteCp = game.turn() === 'w' ? result.cp : -result.cp;
    const mate = cpToMate(whiteCp);

    const pvSan = result.pv.slice(0, 5).map((m) => m.san);
    const pvUci = result.pv.slice(0, 5).map(toUci);
    const bestMove = result.pv[0] ?? null;

    return {
      score: {
        cp: whiteCp,
        mate,
        display: formatScore(whiteCp, mate),
      },
      bestMoveUci: bestMove ? toUci(bestMove) : null,
      bestMoveSan: bestMove ? bestMove.san : null,
      pvSan,
      pvUci,
      depth: requestedDepth,
    };
  }

  async chooseBotMove(fen: string, elo: number): Promise<Move | null> {
    const game = new Chess(fen);
    const moves = game.moves({ verbose: true });
    if (moves.length === 0) return null;
    if (moves.length === 1) return moves[0];

    const clampedElo = Math.max(400, Math.min(2400, elo));

    // At very low Elo, allow occasional playful/novice mistakes
    if (clampedElo <= 600 && Math.random() < 0.45) {
      return moves[Math.floor(Math.random() * moves.length)];
    }

    const depth = clampedElo >= 1900 ? 3 : clampedElo >= 1100 ? 2 : 1;
    const deadlineMs = Date.now() + (depth >= 3 ? 650 : 280);

    // Score each candidate move from the bot's perspective
    const scored: Array<{ move: Move; score: number }> = [];
    moves.sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a));

    for (const move of moves) {
      game.move(move);
      const child = negamax(game, depth - 1, 1, -MATE_CP - 100, MATE_CP + 100, deadlineMs);
      game.undo();
      scored.push({ move, score: -child.cp });
    }

    scored.sort((a, b) => b.score - a.score);

    // Convert Elo to softmax-like selection noise so higher Elo plays tighter
    if (clampedElo >= 2100) {
      return scored[0].move;
    }

    const maxPool = clampedElo >= 1600 ? 2 : clampedElo >= 1200 ? 4 : clampedElo >= 800 ? 6 : Math.min(10, scored.length);
    const noiseCp = Math.round(((2400 - clampedElo) / 2000) * 260);
    const pool = scored.slice(0, maxPool).map((entry) => ({
      move: entry.move,
      noisyScore: entry.score + (Math.random() - 0.5) * noiseCp,
    }));
    pool.sort((a, b) => b.noisyScore - a.noisyScore);
    return pool[0].move;
  }

  dispose(): void {
    // No background worker resources to tear down yet.
  }
}

/**
 * Classifies a player's move based on centipawn loss from the mover's perspective.
 */
export function classifyMove(params: {
  evalBeforeCp: number | null;
  evalAfterCp: number | null;
  movedColor: PlayerColor;
  san: string;
  isBestMove: boolean;
  isCaptureSacrifice?: boolean;
}): { classification: MoveClassification; centipawnLoss: number } {
  const { evalBeforeCp, evalAfterCp, movedColor, san, isBestMove, isCaptureSacrifice } = params;

  if (evalBeforeCp === null || evalAfterCp === null) {
    return { classification: 'good', centipawnLoss: 0 };
  }

  const sign = movedColor === 'w' ? 1 : -1;
  const beforeForMover = evalBeforeCp * sign;
  const afterForMover = evalAfterCp * sign;
  const loss = Math.max(0, beforeForMover - afterForMover);

  if (san.includes('#')) {
    return { classification: 'brilliant', centipawnLoss: 0 };
  }
  if (isBestMove && isCaptureSacrifice && afterForMover >= 150) {
    return { classification: 'brilliant', centipawnLoss: 0 };
  }
  if (isBestMove || loss <= 18) {
    return { classification: 'best', centipawnLoss: Math.round(loss) };
  }
  if (loss <= 65) {
    return { classification: 'good', centipawnLoss: Math.round(loss) };
  }
  if (loss <= 135) {
    return { classification: 'inaccuracy', centipawnLoss: Math.round(loss) };
  }
  if (loss <= 260) {
    return { classification: 'mistake', centipawnLoss: Math.round(loss) };
  }
  return { classification: 'blunder', centipawnLoss: Math.round(loss) };
}

/**
 * Factory entry point for instantiating the active evaluator.
 * Swap in a StockfishWorkerEvaluator here when wiring the Stockfish Web Worker.
 */
export function createEvaluator(): ChessEvaluator {
  return new LocalAlphaBetaEvaluator();
}
