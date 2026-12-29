import type {
  OpeningDatabase,
  OpeningExplorerData,
  OpeningGameRef,
  OpeningMoveStat,
  OpeningTimeRange,
} from '../types/chess';

const CACHE_STORAGE_KEY = 'knightline_opening_explorer_cache_v1';
const PGN_CACHE_STORAGE_KEY = 'knightline_master_pgn_cache_v1';
const MAX_CACHE_ENTRIES = 150;
const MAX_PGN_CACHE_ENTRIES = 40;
export const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const memoryCache = new Map<string, CacheEntry<OpeningExplorerData>>();
const pgnMemoryCache = new Map<string, CacheEntry<string>>();
let cacheHydrated = false;
let pgnHydrated = false;

/**
 * Normalizes a FEN to its first 4 components (board, active color, castling, en passant)
 * so transpositions (e.g. 1. d4 Nf6 2. c4 vs 1. c4 Nf6 2. d4) share the same cache & stats.
 */
export function normalizeFen(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  return parts.slice(0, 4).join(' ');
}

function buildCacheKey(fen: string, db: OpeningDatabase, timeRange: OpeningTimeRange): string {
  return `${db}|${timeRange}|${normalizeFen(fen)}`;
}

function hydrateCache(): void {
  if (cacheHydrated) return;
  cacheHydrated = true;
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, CacheEntry<OpeningExplorerData>>;
    for (const [k, v] of Object.entries(parsed)) {
      if (v && v.data && typeof v.timestamp === 'number') {
        memoryCache.set(k, v);
      }
    }
  } catch {
    // Ignore storage read errors
  }
}

function persistCache(): void {
  try {
    const entries = Array.from(memoryCache.entries());
    const trimmed = entries.length > MAX_CACHE_ENTRIES ? entries.slice(-MAX_CACHE_ENTRIES) : entries;
    if (entries.length > MAX_CACHE_ENTRIES) {
      memoryCache.clear();
      for (const [k, v] of trimmed) memoryCache.set(k, v);
    }
    const obj: Record<string, CacheEntry<OpeningExplorerData>> = {};
    for (const [k, v] of trimmed) obj[k] = v;
    localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore quota errors
  }
}

function touchCache(key: string, entry: CacheEntry<OpeningExplorerData>): void {
  memoryCache.delete(key);
  memoryCache.set(key, entry);
}

function hydratePgnCache(): void {
  if (pgnHydrated) return;
  pgnHydrated = true;
  try {
    const raw = localStorage.getItem(PGN_CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, CacheEntry<string>>;
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v.data === 'string' && typeof v.timestamp === 'number') {
        pgnMemoryCache.set(k, v);
      }
    }
  } catch {
    // Ignore storage read errors
  }
}

function persistPgnCache(): void {
  try {
    const entries = Array.from(pgnMemoryCache.entries());
    const trimmed =
      entries.length > MAX_PGN_CACHE_ENTRIES ? entries.slice(-MAX_PGN_CACHE_ENTRIES) : entries;
    if (entries.length > MAX_PGN_CACHE_ENTRIES) {
      pgnMemoryCache.clear();
      for (const [k, v] of trimmed) pgnMemoryCache.set(k, v);
    }
    const obj: Record<string, CacheEntry<string>> = {};
    for (const [k, v] of trimmed) obj[k] = v;
    localStorage.setItem(PGN_CACHE_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore quota errors
  }
}

export function clearOpeningCacheForFen(
  fen: string,
  db: OpeningDatabase,
  timeRange: OpeningTimeRange,
): void {
  hydrateCache();
  const key = buildCacheKey(fen, db, timeRange);
  memoryCache.delete(key);
  persistCache();
}

export function pickWeightedMove(moves: OpeningMoveStat[]): OpeningMoveStat | null {
  if (!moves.length) return null;
  const weighted = moves
    .map((m) => ({ move: m, total: Math.max(0, m.white + m.draws + m.black) }))
    .filter((x) => x.total > 0);
  if (!weighted.length) return moves[0] ?? null;
  const sum = weighted.reduce((acc, x) => acc + x.total, 0);
  let r = Math.random() * sum;
  for (const item of weighted) {
    r -= item.total;
    if (r <= 0) return item.move;
  }
  return weighted[0].move;
}

export function mergeLatestGames(data: OpeningExplorerData | null, limit = 5): OpeningGameRef[] {
  if (!data) return [];
  const combined = [...(data.recentGames ?? []), ...(data.topGames ?? [])];
  const seen = new Set<string>();
  const unique: OpeningGameRef[] = [];
  for (const g of combined) {
    if (!g || !g.id || seen.has(g.id)) continue;
    seen.add(g.id);
    unique.push(g);
  }
  unique.sort((a, b) => {
    const yearDiff = (b.year ?? 0) - (a.year ?? 0);
    if (yearDiff !== 0) return yearDiff;
    return (b.month ?? '').localeCompare(a.month ?? '');
  });
  return unique.slice(0, limit);
}

/**
 * Offline fallback dictionary for starting position & 20 classic opening lines
 * so Opening Explorer works even without internet in Android .apk builds.
 */
const OFFLINE_FALLBACK: Record<string, OpeningExplorerData> = {
  // Starting position
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -': {
    white: 830000,
    draws: 670000,
    black: 620000,
    opening: { eco: 'A00', name: 'Starting Position' },
    moves: [
      { uci: 'e2e4', san: 'e4', white: 405000, draws: 300000, black: 295000 },
      { uci: 'd2d4', san: 'd4', white: 285000, draws: 245000, black: 205000 },
      { uci: 'c2c4', san: 'c4', white: 75000, draws: 68000, black: 57000 },
      { uci: 'g1f3', san: 'Nf3', white: 58000, draws: 54000, black: 44000 },
    ],
  },
  // 1. e4
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -': {
    white: 405000,
    draws: 300000,
    black: 295000,
    opening: { eco: 'B00', name: "King's Pawn Opening" },
    moves: [
      { uci: 'c7c5', san: 'c5', white: 148000, draws: 112000, black: 118000 },
      { uci: 'e7e5', san: 'e5', white: 115000, draws: 89000, black: 78000 },
      { uci: 'e7e6', san: 'e6', white: 58000, draws: 41000, black: 39000 },
      { uci: 'c7c6', san: 'c6', white: 38000, draws: 28000, black: 26000 },
    ],
  },
  // 1. e4 c5 (Sicilian Defense)
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -': {
    white: 148000,
    draws: 112000,
    black: 118000,
    opening: { eco: 'B20', name: 'Sicilian Defense' },
    moves: [
      { uci: 'g1f3', san: 'Nf3', white: 120000, draws: 92000, black: 95000 },
      { uci: 'b1c3', san: 'Nc3', white: 12000, draws: 8500, black: 9500 },
      { uci: 'c2c3', san: 'c3', white: 9500, draws: 7000, black: 7500 },
    ],
  },
  // 1. e4 c5 2. Nf3 d6
  'rnbqkbnr/pp2pppp/3p4/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -': {
    white: 52000,
    draws: 40000,
    black: 42000,
    opening: { eco: 'B50', name: 'Sicilian Defense' },
    moves: [
      { uci: 'd2d4', san: 'd4', white: 46000, draws: 36000, black: 38000 },
      { uci: 'f1b5', san: 'Bb5+', white: 3500, draws: 2800, black: 2500 },
    ],
  },
  // 1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 (Najdorf)
  'rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq -': {
    white: 18500,
    draws: 14000,
    black: 15000,
    opening: { eco: 'B90', name: 'Sicilian Defense: Najdorf Variation' },
    moves: [
      { uci: 'c1e3', san: 'Be3', white: 5200, draws: 3800, black: 4100 },
      { uci: 'f1e2', san: 'Be2', white: 4100, draws: 3400, black: 3000 },
      { uci: 'c1g5', san: 'Bg5', white: 3900, draws: 2900, black: 3200 },
      { uci: 'f1c4', san: 'Bc4', white: 1900, draws: 1200, black: 1600 },
    ],
  },
  // 1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 g6 (Dragon)
  'rnbqkb1r/pp2pp1p/3p1np1/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq -': {
    white: 6200,
    draws: 3600,
    black: 4400,
    opening: { eco: 'B70', name: 'Sicilian Defense: Dragon Variation' },
    moves: [
      { uci: 'c1e3', san: 'Be3', white: 3600, draws: 2000, black: 2600 },
      { uci: 'f1e2', san: 'Be2', white: 1200, draws: 800, black: 800 },
    ],
  },
  // 1. e4 e5
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -': {
    white: 115000,
    draws: 89000,
    black: 78000,
    opening: { eco: 'C20', name: "King's Pawn Game" },
    moves: [
      { uci: 'g1f3', san: 'Nf3', white: 102000, draws: 80000, black: 68000 },
      { uci: 'f1c4', san: 'Bc4', white: 5200, draws: 3400, black: 3800 },
      { uci: 'b1c3', san: 'Nc3', white: 3800, draws: 2600, black: 2900 },
    ],
  },
  // 1. e4 e5 2. Nf3 Nc6
  'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -': {
    white: 82000,
    draws: 64000,
    black: 54000,
    opening: { eco: 'C44', name: "King's Knight Opening" },
    moves: [
      { uci: 'f1b5', san: 'Bb5', white: 51000, draws: 43000, black: 31000 },
      { uci: 'f1c4', san: 'Bc4', white: 19000, draws: 13000, black: 14000 },
      { uci: 'd2d4', san: 'd4', white: 8200, draws: 5400, black: 5800 },
    ],
  },
  // 1. e4 e5 2. Nf3 Nc6 3. Bb5 (Ruy Lopez)
  'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq -': {
    white: 51000,
    draws: 43000,
    black: 31000,
    opening: { eco: 'C60', name: 'Ruy Lopez' },
    moves: [
      { uci: 'a7a6', san: 'a6', white: 35000, draws: 29000, black: 21000 },
      { uci: 'g8f6', san: 'Nf6', white: 11000, draws: 11000, black: 7200 },
      { uci: 'f8c5', san: 'Bc5', white: 2100, draws: 1500, black: 1300 },
    ],
  },
  // 1. e4 e5 2. Nf3 Nc6 3. Bc4 (Italian Game)
  'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq -': {
    white: 19000,
    draws: 13000,
    black: 14000,
    opening: { eco: 'C50', name: 'Italian Game' },
    moves: [
      { uci: 'f8c5', san: 'Bc5', white: 11500, draws: 8200, black: 8400 },
      { uci: 'g8f6', san: 'Nf6', white: 6800, draws: 4400, black: 4900 },
    ],
  },
  // 1. e4 e6 (French Defense)
  'rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -': {
    white: 58000,
    draws: 41000,
    black: 39000,
    opening: { eco: 'C00', name: 'French Defense' },
    moves: [
      { uci: 'd2d4', san: 'd4', white: 52000, draws: 37000, black: 35000 },
      { uci: 'd2d3', san: 'd3', white: 3200, draws: 2400, black: 2100 },
    ],
  },
  // 1. e4 c6 (Caro-Kann Defense)
  'rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -': {
    white: 38000,
    draws: 28000,
    black: 26000,
    opening: { eco: 'B10', name: 'Caro-Kann Defense' },
    moves: [
      { uci: 'd2d4', san: 'd4', white: 33000, draws: 24500, black: 22500 },
      { uci: 'b1c3', san: 'Nc3', white: 2800, draws: 2000, black: 1900 },
    ],
  },
  // 1. d4
  'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq -': {
    white: 285000,
    draws: 245000,
    black: 205000,
    opening: { eco: 'A40', name: "Queen's Pawn Game" },
    moves: [
      { uci: 'g8f6', san: 'Nf6', white: 175000, draws: 155000, black: 125000 },
      { uci: 'd7d5', san: 'd5', white: 92000, draws: 78000, black: 62000 },
      { uci: 'e7e6', san: 'e6', white: 11000, draws: 8000, black: 9000 },
    ],
  },
  // 1. d4 d5
  'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq -': {
    white: 92000,
    draws: 78000,
    black: 62000,
    opening: { eco: 'D00', name: "Queen's Pawn Game" },
    moves: [
      { uci: 'c2c4', san: 'c4', white: 68000, draws: 58000, black: 44000 },
      { uci: 'g1f3', san: 'Nf3', white: 14000, draws: 12000, black: 10000 },
      { uci: 'c1f4', san: 'Bf4', white: 7200, draws: 5600, black: 5800 },
    ],
  },
  // 1. d4 d5 2. c4 (Queen's Gambit)
  'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq -': {
    white: 68000,
    draws: 58000,
    black: 44000,
    opening: { eco: 'D06', name: "Queen's Gambit" },
    moves: [
      { uci: 'e7e6', san: 'e6', white: 31000, draws: 27000, black: 19000 },
      { uci: 'c7c6', san: 'c6', white: 21000, draws: 18500, black: 14000 },
      { uci: 'd5c4', san: 'dxc4', white: 11500, draws: 9500, black: 7500 },
    ],
  },
  // 1. d4 d5 2. Bf4 (London System)
  'rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq -': {
    white: 7200,
    draws: 5600,
    black: 5800,
    opening: { eco: 'D00', name: 'London System' },
    moves: [
      { uci: 'g8f6', san: 'Nf6', white: 4200, draws: 3400, black: 3300 },
      { uci: 'c7c5', san: 'c5', white: 1400, draws: 1100, black: 1200 },
    ],
  },
  // 1. d4 Nf6
  'rnbqkb1r/pppppppp/5n2/8/3P4/8/PPP1PPPP/RNBQKBNR w KQkq -': {
    white: 175000,
    draws: 155000,
    black: 125000,
    opening: { eco: 'A45', name: 'Indian Game' },
    moves: [
      { uci: 'c2c4', san: 'c4', white: 128000, draws: 116000, black: 91000 },
      { uci: 'g1f3', san: 'Nf3', white: 32000, draws: 28000, black: 22000 },
      { uci: 'c1f4', san: 'Bf4', white: 6800, draws: 5200, black: 5400 },
    ],
  },
  // 1. d4 Nf6 2. c4 g6 (King's Indian / Grunfeld)
  'rnbqkb1r/pppppp1p/5np1/8/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -': {
    white: 54000,
    draws: 44000,
    black: 41000,
    opening: { eco: 'E60', name: "King's Indian Defense" },
    moves: [
      { uci: 'b1c3', san: 'Nc3', white: 44000, draws: 36000, black: 34000 },
      { uci: 'g1f3', san: 'Nf3', white: 6800, draws: 5600, black: 4900 },
    ],
  },
  // 1. c4 (English Opening)
  'rnbqkbnr/pppppppp/8/8/2P5/8/PP1PPPPP/RNBQKBNR b KQkq -': {
    white: 75000,
    draws: 68000,
    black: 57000,
    opening: { eco: 'A10', name: 'English Opening' },
    moves: [
      { uci: 'g8f6', san: 'Nf6', white: 28000, draws: 26000, black: 21000 },
      { uci: 'e7e5', san: 'e5', white: 22000, draws: 19000, black: 17000 },
      { uci: 'c7c5', san: 'c5', white: 14000, draws: 13500, black: 10500 },
    ],
  },
  // 1. Nf3 (Reti Opening)
  'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq -': {
    white: 58000,
    draws: 54000,
    black: 44000,
    opening: { eco: 'A04', name: 'Réti Opening' },
    moves: [
      { uci: 'g8f6', san: 'Nf6', white: 26000, draws: 25000, black: 19000 },
      { uci: 'd7d5', san: 'd5', white: 21000, draws: 19000, black: 16000 },
      { uci: 'c7c5', san: 'c5', white: 6800, draws: 6200, black: 5500 },
    ],
  },
};

export async function fetchOpeningExplorer(
  fen: string,
  db: OpeningDatabase,
  timeRange: OpeningTimeRange,
  options?: { signal?: AbortSignal; forceRefresh?: boolean },
): Promise<OpeningExplorerData> {
  hydrateCache();
  const normalized = normalizeFen(fen);
  const key = buildCacheKey(normalized, db, timeRange);

  if (options?.forceRefresh) {
    memoryCache.delete(key);
    persistCache();
  } else {
    const cached = memoryCache.get(key);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      touchCache(key, cached);
      return { ...cached.data, source: 'cache' };
    }
  }

  const baseUrl =
    db === 'masters'
      ? 'https://explorer.lichess.ovh/masters'
      : 'https://explorer.lichess.ovh/lichess';
  const params = new URLSearchParams({ fen: normalized, moves: '12' });
  if (db === 'lichess') {
    params.set('ratings', '1600,1800,2000,2200,2500');
    params.set('speeds', 'blitz,rapid,classical');
    if (timeRange === 'recent') params.set('since', '2020-01');
  } else if (timeRange === 'recent') {
    params.set('since', '2020');
  }

  try {
    const res = await fetch(`${baseUrl}?${params.toString()}`, {
      signal: options?.signal,
      headers: { Accept: 'application/json' },
    });

    if (res.status === 429) {
      const stale = memoryCache.get(key);
      if (stale) return { ...stale.data, source: 'cache' };
      const offline = OFFLINE_FALLBACK[normalized];
      if (offline) return { ...offline, source: 'offline' };
      throw new Error('Lichess rate limit reached (HTTP 429). Please wait a moment and retry.');
    }

    if (!res.ok) {
      throw new Error(`Explorer API error (HTTP ${res.status})`);
    }

    const json = (await res.json()) as OpeningExplorerData;
    const normalizedData: OpeningExplorerData = {
      white: json.white ?? 0,
      draws: json.draws ?? 0,
      black: json.black ?? 0,
      moves: Array.isArray(json.moves) ? json.moves : [],
      recentGames: Array.isArray(json.recentGames) ? json.recentGames : [],
      topGames: Array.isArray(json.topGames) ? json.topGames : [],
      opening: json.opening ?? null,
      source: 'live',
    };

    memoryCache.set(key, { data: normalizedData, timestamp: Date.now() });
    persistCache();
    return normalizedData;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const stale = memoryCache.get(key);
    if (stale) return { ...stale.data, source: 'cache' };
    const offline = OFFLINE_FALLBACK[normalized];
    if (offline) return { ...offline, source: 'offline' };
    throw err instanceof Error ? err : new Error('Unable to load opening database.');
  }
}

export async function fetchMasterGamePgn(gameId: string, signal?: AbortSignal): Promise<string> {
  hydratePgnCache();
  const cached = pgnMemoryCache.get(gameId);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS * 7) {
    return cached.data;
  }

  const res = await fetch(
    `https://lichess.org/game/export/${encodeURIComponent(gameId)}?clocks=false&evals=false`,
    {
      signal,
      headers: { Accept: 'application/x-chess-pgn' },
    },
  );
  if (!res.ok) {
    throw new Error(`Could not load game PGN (HTTP ${res.status}). Check your internet connection.`);
  }
  const pgn = (await res.text()).trim();
  if (!pgn) {
    throw new Error('Empty PGN returned from Lichess.');
  }
  pgnMemoryCache.set(gameId, { data: pgn, timestamp: Date.now() });
  persistPgnCache();
  return pgn;
}
