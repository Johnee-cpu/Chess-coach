import { describe, expect, it } from 'vitest';
import {
  LICHESS_WIN_PROB_MULTIPLIER,
  classifyMove,
  cpToWinProbability,
  scoreToWinProbability,
} from './classifyMove';

/** Inverse of Lichess cp -> win probability curve, for constructing exact delta tests. */
function winProbToCp(winProb: number): number {
  const ratio = (winProb - 50) / 50;
  return Math.log((1 - ratio) / (1 + ratio)) / LICHESS_WIN_PROB_MULTIPLIER;
}

describe('cpToWinProbability', () => {
  it('maps 0 centipawns to 50%', () => {
    expect(cpToWinProbability(0)).toBeCloseTo(50, 6);
  });

  it('is symmetric around 50%', () => {
    for (const cp of [50, 150, 300, 600, 1000]) {
      expect(cpToWinProbability(cp) + cpToWinProbability(-cp)).toBeCloseTo(100, 6);
    }
  });

  it('increases monotonically with centipawns', () => {
    expect(cpToWinProbability(100)).toBeGreaterThan(cpToWinProbability(0));
    expect(cpToWinProbability(400)).toBeGreaterThan(cpToWinProbability(100));
    expect(cpToWinProbability(-100)).toBeLessThan(cpToWinProbability(0));
  });

  it('handles extreme and infinite values safely', () => {
    expect(cpToWinProbability(Infinity)).toBe(100);
    expect(cpToWinProbability(-Infinity)).toBe(0);
    expect(cpToWinProbability(10000)).toBeCloseTo(100, 3);
    expect(cpToWinProbability(-10000)).toBeCloseTo(0, 3);
  });

  it('matches known Lichess formula output at +300cp', () => {
    const expected = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * 300)) - 1);
    expect(cpToWinProbability(300)).toBeCloseTo(expected, 6);
  });
});

describe('scoreToWinProbability', () => {
  it('flips perspective for Black', () => {
    expect(scoreToWinProbability({ cp: 200 }, 'w')).toBeGreaterThan(50);
    expect(scoreToWinProbability({ cp: 200 }, 'b')).toBeLessThan(50);
    expect(
      scoreToWinProbability({ cp: 200 }, 'w') + scoreToWinProbability({ cp: 200 }, 'b'),
    ).toBeCloseTo(100, 6);
  });

  it('maps forced mates to 100% or 0% depending on perspective', () => {
    expect(scoreToWinProbability({ cp: 0, mate: 3 }, 'w')).toBe(100);
    expect(scoreToWinProbability({ cp: 0, mate: 3 }, 'b')).toBe(0);
    expect(scoreToWinProbability({ cp: 0, mate: -2 }, 'w')).toBe(0);
    expect(scoreToWinProbability({ cp: 0, mate: -2 }, 'b')).toBe(100);
  });
});

describe('classifyMove', () => {
  it('classifies a sound best-move sacrifice as Brilliant', () => {
    const result = classifyMove({
      evalBefore: { cp: 100 },
      evalAfter: { cp: 180 },
      movedColor: 'w',
      isBestMove: true,
      isSacrifice: true,
    });
    expect(result.classification).toBe('Brilliant');
    expect(result.winProbLoss).toBe(0);
  });

  it('classifies a sacrifice delivering forced mate as Brilliant', () => {
    const result = classifyMove({
      evalBefore: { cp: 700 },
      evalAfter: { cp: 0, mate: 3 },
      movedColor: 'w',
      isBestMove: true,
      isSacrifice: true,
    });
    expect(result.classification).toBe('Brilliant');
  });

  it('does not classify a sacrifice as Brilliant if it is already losing', () => {
    const result = classifyMove({
      evalBefore: { cp: -400 },
      evalAfter: { cp: -380 },
      movedColor: 'w',
      isBestMove: true,
      isSacrifice: true,
    });
    expect(result.classification).toBe('Best');
  });

  it('does not classify a sacrifice as Brilliant if already trivially winning without new mate', () => {
    const result = classifyMove({
      evalBefore: { cp: 900 }, // > 95% win probability
      evalAfter: { cp: 920 },
      movedColor: 'w',
      isBestMove: true,
      isSacrifice: true,
    });
    expect(result.classification).toBe('Best');
  });

  it('does not classify a blunder sacrifice as Brilliant', () => {
    const result = classifyMove({
      evalBefore: { cp: 200 },
      evalAfter: { cp: -300 },
      movedColor: 'w',
      isBestMove: false,
      isSacrifice: true,
    });
    expect(result.classification).toBe('Blunder');
  });

  it('classifies the engine best move as Best', () => {
    const result = classifyMove({
      evalBefore: { cp: 50 },
      evalAfter: { cp: 50 },
      movedColor: 'w',
      isBestMove: true,
    });
    expect(result.classification).toBe('Best');
    expect(result.winProbLoss).toBeCloseTo(0, 6);
  });

  it('classifies tiny loss (<= 2%) as Best even without isBestMove flag', () => {
    const beforeCp = winProbToCp(60);
    const afterCp = winProbToCp(58.2); // 1.8% loss
    const result = classifyMove({
      evalBefore: { cp: beforeCp },
      evalAfter: { cp: afterCp },
      movedColor: 'w',
      isBestMove: false,
    });
    expect(result.classification).toBe('Best');
    expect(result.winProbLoss).toBeCloseTo(1.8, 5);
  });

  it('classifies loss between 2% and 10% as Good', () => {
    const beforeCp = winProbToCp(60);
    const afterCp = winProbToCp(54); // 6% loss
    const result = classifyMove({
      evalBefore: { cp: beforeCp },
      evalAfter: { cp: afterCp },
      movedColor: 'w',
    });
    expect(result.classification).toBe('Good');
    expect(result.winProbLoss).toBeCloseTo(6, 5);
  });

  it('classifies loss between 10% and 20% as Inaccuracy', () => {
    const beforeCp = winProbToCp(65);
    const afterCp = winProbToCp(50); // 15% loss
    const result = classifyMove({
      evalBefore: { cp: beforeCp },
      evalAfter: { cp: afterCp },
      movedColor: 'w',
    });
    expect(result.classification).toBe('Inaccuracy');
    expect(result.winProbLoss).toBeCloseTo(15, 5);
  });

  it('classifies loss between 20% and 30% as Mistake', () => {
    const beforeCp = winProbToCp(70);
    const afterCp = winProbToCp(45); // 25% loss
    const result = classifyMove({
      evalBefore: { cp: beforeCp },
      evalAfter: { cp: afterCp },
      movedColor: 'w',
    });
    expect(result.classification).toBe('Mistake');
    expect(result.winProbLoss).toBeCloseTo(25, 5);
  });

  it('classifies loss >= 30% as Blunder', () => {
    const beforeCp = winProbToCp(70);
    const afterCp = winProbToCp(35); // 35% loss
    const result = classifyMove({
      evalBefore: { cp: beforeCp },
      evalAfter: { cp: afterCp },
      movedColor: 'w',
    });
    expect(result.classification).toBe('Blunder');
    expect(result.winProbLoss).toBeCloseTo(35, 5);
  });

  it('correctly applies thresholds from Black perspective', () => {
    // Black goes from winning (-winProbToCp(70)) to equal (0) -> 20% win prob loss = Mistake
    const result = classifyMove({
      evalBefore: { cp: -winProbToCp(70) },
      evalAfter: { cp: 0 },
      movedColor: 'b',
    });
    expect(result.winProbBefore).toBeCloseTo(70, 5);
    expect(result.winProbAfter).toBeCloseTo(50, 5);
    expect(result.classification).toBe('Mistake');
  });

  it('classifies Black hanging mate as Blunder', () => {
    const result = classifyMove({
      evalBefore: { cp: -50 }, // slightly better for Black (>50%)
      evalAfter: { cp: 0, mate: 2 }, // White mates in 2 -> 0% for Black
      movedColor: 'b',
    });
    expect(result.classification).toBe('Blunder');
    expect(result.winProbAfter).toBe(0);
    expect(result.winProbLoss).toBeGreaterThan(50);
  });

  it('clamps negative win probability loss to 0', () => {
    const result = classifyMove({
      evalBefore: { cp: 0 },
      evalAfter: { cp: 150 },
      movedColor: 'w',
    });
    expect(result.winProbLoss).toBe(0);
    expect(result.classification).toBe('Best');
  });
});
