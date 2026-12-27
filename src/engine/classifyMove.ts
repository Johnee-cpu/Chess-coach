export type MoveClassification =
  | 'Brilliant'
  | 'Best'
  | 'Good'
  | 'Inaccuracy'
  | 'Mistake'
  | 'Blunder';

export type PlayerColor = 'w' | 'b';

/**
 * Engine evaluation score expressed from White's perspective.
 * Either centipawns (`cp`) or forced mate distance (`mate`, where positive favors White).
 */
export interface EvalScore {
  cp: number;
  mate?: number | null;
}

export interface ClassifyMoveInput {
  /** Evaluation before the move (White's perspective). */
  evalBefore: EvalScore;
  /** Evaluation after the move (White's perspective). */
  evalAfter: EvalScore;
  /** Color of the player who made the move. */
  movedColor: PlayerColor;
  /** Whether the played move matches the engine's top choice. */
  isBestMove?: boolean;
  /** Whether the move sacrifices material (as determined by tactical/material analysis). */
  isSacrifice?: boolean;
}

export interface ClassifyMoveResult {
  classification: MoveClassification;
  /** Win probability before the move from the mover's perspective (0–100). */
  winProbBefore: number;
  /** Win probability after the move from the mover's perspective (0–100). */
  winProbAfter: number;
  /** Win probability lost by the move (0–100, clamped at 0). */
  winProbLoss: number;
}

/**
 * Lichess logistic constant derived from empirical game outcome data.
 * See: https://lichess.org/page/accuracy
 */
export const LICHESS_WIN_PROB_MULTIPLIER = -0.00368208;

/**
 * Lichess win-probability loss thresholds (percentage points on a 0–100 scale).
 */
export const CLASSIFICATION_THRESHOLDS = {
  bestMaxLoss: 2,
  inaccuracyMinLoss: 10,
  mistakeMinLoss: 20,
  blunderMinLoss: 30,
} as const;

/**
 * Converts a centipawn score (from the player's perspective) into a Lichess
 * win probability in the range [0, 100].
 */
export function cpToWinProbability(cp: number): number {
  if (!Number.isFinite(cp)) {
    return cp > 0 ? 100 : 0;
  }
  const winProb = 50 + 50 * (2 / (1 + Math.exp(LICHESS_WIN_PROB_MULTIPLIER * cp)) - 1);
  return Math.max(0, Math.min(100, winProb));
}

/**
 * Converts an evaluation score (White's perspective) into a win probability
 * in [0, 100] from the specified player's perspective.
 */
export function scoreToWinProbability(score: EvalScore, perspective: PlayerColor): number {
  const sign = perspective === 'w' ? 1 : -1;

  if (score.mate !== undefined && score.mate !== null) {
    if (score.mate === 0) {
      return score.cp === 0 ? 50 : score.cp * sign > 0 ? 100 : 0;
    }
    return score.mate * sign > 0 ? 100 : 0;
  }

  return cpToWinProbability(score.cp * sign);
}

/**
 * Classifies a chess move using Lichess win-probability delta math:
 * - `Brilliant`: Sound material sacrifice that is the engine's top choice (or within best threshold)
 *   in a non-trivial position (not already completely winning unless delivering a forced mate).
 * - `Best`: Matches the engine's best move or loses <= 2% win probability.
 * - `Good`: Loses < 10% win probability.
 * - `Inaccuracy`: Loses >= 10% and < 20% win probability.
 * - `Mistake`: Loses >= 20% and < 30% win probability.
 * - `Blunder`: Loses >= 30% win probability.
 */
export function classifyMove(input: ClassifyMoveInput): ClassifyMoveResult {
  const {
    evalBefore,
    evalAfter,
    movedColor,
    isBestMove = false,
    isSacrifice = false,
  } = input;

  const winProbBefore = scoreToWinProbability(evalBefore, movedColor);
  const winProbAfter = scoreToWinProbability(evalAfter, movedColor);
  const winProbLoss = Math.max(0, winProbBefore - winProbAfter);

  const sign = movedColor === 'w' ? 1 : -1;
  const deliversForcedMate =
    evalAfter.mate !== undefined && evalAfter.mate !== null && evalAfter.mate * sign > 0;
  const alreadyForcedMate =
    evalBefore.mate !== undefined && evalBefore.mate !== null && evalBefore.mate * sign > 0;

  let classification: MoveClassification;

  if (
    isSacrifice &&
    (isBestMove || winProbLoss <= CLASSIFICATION_THRESHOLDS.bestMaxLoss) &&
    winProbAfter >= 50 &&
    (winProbBefore < 95 || (deliversForcedMate && !alreadyForcedMate))
  ) {
    classification = 'Brilliant';
  } else if (winProbLoss >= CLASSIFICATION_THRESHOLDS.blunderMinLoss) {
    classification = 'Blunder';
  } else if (winProbLoss >= CLASSIFICATION_THRESHOLDS.mistakeMinLoss) {
    classification = 'Mistake';
  } else if (winProbLoss >= CLASSIFICATION_THRESHOLDS.inaccuracyMinLoss) {
    classification = 'Inaccuracy';
  } else if (isBestMove || winProbLoss <= CLASSIFICATION_THRESHOLDS.bestMaxLoss) {
    classification = 'Best';
  } else {
    classification = 'Good';
  }

  return {
    classification,
    winProbBefore,
    winProbAfter,
    winProbLoss,
  };
}
