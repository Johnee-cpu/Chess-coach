import { Chess, type PieceSymbol } from 'chess.js';
import type { MoveClassification, MoveRecord, PlayerColor } from '../types/chess';

export const PIECE_UNICODE: Record<PlayerColor, Record<PieceSymbol, string>> = {
  w: { p: '♙', n: '♘', b: '♗', r: '♖', q: '♕', k: '♔' },
  b: { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' },
};

const START_COUNTS: Record<PieceSymbol, number> = {
  p: 8,
  n: 2,
  b: 2,
  r: 2,
  q: 1,
  k: 1,
};

const MATERIAL_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export interface CapturedSummary {
  whiteCaptured: PieceSymbol[]; // black pieces captured by White
  blackCaptured: PieceSymbol[]; // white pieces captured by Black
  advantageWhite: number; // positive means White up material
}

export function getCapturedPieces(fen: string): CapturedSummary {
  const counts: Record<PlayerColor, Record<PieceSymbol, number>> = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
  };

  try {
    const game = new Chess(fen);
    const board = game.board();
    for (const row of board) {
      for (const cell of row) {
        if (cell) counts[cell.color][cell.type] += 1;
      }
    }
  } catch {
    return { whiteCaptured: [], blackCaptured: [], advantageWhite: 0 };
  }

  const order: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];
  const whiteCaptured: PieceSymbol[] = [];
  const blackCaptured: PieceSymbol[] = [];
  let whitePoints = 0;
  let blackPoints = 0;

  for (const sym of order) {
    whitePoints += counts.w[sym] * MATERIAL_VALUE[sym];
    blackPoints += counts.b[sym] * MATERIAL_VALUE[sym];
    const missingBlack = Math.max(0, START_COUNTS[sym] - counts.b[sym]);
    const missingWhite = Math.max(0, START_COUNTS[sym] - counts.w[sym]);
    for (let i = 0; i < missingBlack; i++) whiteCaptured.push(sym);
    for (let i = 0; i < missingWhite; i++) blackCaptured.push(sym);
  }

  return {
    whiteCaptured,
    blackCaptured,
    advantageWhite: whitePoints - blackPoints,
  };
}

export function getEloLabel(elo: number): string {
  if (elo < 700) return 'Novice';
  if (elo < 1000) return 'Beginner';
  if (elo < 1250) return 'Casual';
  if (elo < 1500) return 'Club';
  if (elo < 1750) return 'Intermediate';
  if (elo < 2000) return 'Advanced';
  if (elo < 2250) return 'Expert';
  return 'Master';
}

export interface MovePair {
  moveNumber: number;
  white: MoveRecord | null;
  black: MoveRecord | null;
}

export function groupMovesIntoPairs(moves: MoveRecord[]): MovePair[] {
  const pairs: MovePair[] = [];
  for (const move of moves) {
    let pair = pairs.find((p) => p.moveNumber === move.moveNumber);
    if (!pair) {
      pair = { moveNumber: move.moveNumber, white: null, black: null };
      pairs.push(pair);
    }
    if (move.color === 'w') pair.white = move;
    else pair.black = move;
  }
  return pairs;
}

export const CLASSIFICATION_META: Record<
  MoveClassification,
  { label: string; symbol: string; className: string; dotColor: string }
> = {
  brilliant: {
    label: 'Brilliant',
    symbol: '!!',
    className: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
    dotColor: 'text-cyan-300',
  },
  best: {
    label: 'Best',
    symbol: '★',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    dotColor: 'text-emerald-300',
  },
  good: {
    label: 'Good',
    symbol: '✓',
    className: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
    dotColor: 'text-sky-300',
  },
  inaccuracy: {
    label: 'Inaccuracy',
    symbol: '?!',
    className: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    dotColor: 'text-amber-300',
  },
  mistake: {
    label: 'Mistake',
    symbol: '?',
    className: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
    dotColor: 'text-orange-300',
  },
  blunder: {
    label: 'Blunder',
    symbol: '??',
    className: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
    dotColor: 'text-rose-300',
  },
};

// Lightweight Web Audio API chess move sounds (no external audio URLs)
let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    audioCtx = new AudioCtor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

export function playChessSound(kind: 'move' | 'capture' | 'check' | 'end', enabled: boolean) {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);

  if (kind === 'move') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.065);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.start(now);
    osc.stop(now + 0.075);
  } else if (kind === 'capture') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(70, now + 0.11);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.115);
    osc.start(now);
    osc.stop(now + 0.12);
  } else if (kind === 'check') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.09);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.start(now);
    osc.stop(now + 0.15);
  } else {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(392, now);
    osc.frequency.setValueAtTime(523.25, now + 0.12);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.start(now);
    osc.stop(now + 0.36);
  }
}
