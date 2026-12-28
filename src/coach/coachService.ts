import type { CoachInsight, PlayerColor } from '../types/chess';

export interface CoachAnalyzeRequest {
  fen: string;
  pgn?: string;
  lastMoveSan?: string;
  lastMoveFrom?: string;
  lastMoveTo?: string;
  playedBy?: PlayerColor;
  classification?: string;
  evalBefore?: string | number;
  evalAfter?: string | number;
  bestMoveSan?: string | null;
  pv?: string[];
  bestLineSan?: string[];
  isHint?: boolean;
  isBlunderIntercept?: boolean;
  userQuestion?: string;
  history?: Array<{ role: string; text: string }>;
}

export async function requestCoachFeedback(payload: CoachAnalyzeRequest): Promise<CoachInsight> {
  const apiBase = import.meta.env.VITE_API_BASE_URL || '';
  const res = await fetch(`${apiBase}/api/coach`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      pv: payload.pv ?? payload.bestLineSan ?? [],
    }),
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const statusText = res.statusText ? ` ${res.statusText}` : '';
    throw new Error(`AI Coach request failed (HTTP ${res.status}${statusText}).`);
  }

  const data = (await res.json().catch(() => ({}))) as Partial<CoachInsight> & { error?: string };
  if (!res.ok) {
    throw new Error(data?.error || `Could not reach the AI Coach (HTTP ${res.status}).`);
  }

  return {
    headline: data.headline || 'Coach Insight',
    explanation: data.explanation || 'Consider the Stockfish-recommended continuation.',
    tacticalTheme: data.tacticalTheme || 'Tactics',
    keySquare: data.keySquare || '',
    followUpTip: data.followUpTip || '',
    source: payload.isHint ? 'hint' : 'move',
    moveSan: payload.lastMoveSan ?? payload.bestMoveSan ?? undefined,
  };
}
