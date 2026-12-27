import type { EvalScore, PlayerColor } from './classifyMove';

export const DEFAULT_STOCKFISH_WORKER_URL = '/stockfish/stockfish-19-lite-single.js';
export const DEFAULT_ANALYSIS_DEPTH = 12;

export interface AnalyzeOptions {
  depth?: number;
  movetimeMs?: number;
  multiPv?: number;
}

export interface AnalysisLine {
  multipv: number;
  depth: number;
  /** Evaluation from White's perspective. */
  score: EvalScore & { mate: number | null };
  pv: string[];
}

export interface PositionAnalysis {
  fen: string;
  bestMove: string | null;
  ponder: string | null;
  depth: number;
  /** Top-line evaluation from White's perspective. */
  score: EvalScore & { mate: number | null };
  pv: string[];
  lines: AnalysisLine[];
}

type LineListener = (line: string) => void;

function sideToMoveFromFen(fen: string): PlayerColor {
  const active = fen.trim().split(/\s+/)[1];
  return active === 'b' ? 'b' : 'w';
}

function parseInfoLine(
  line: string,
  turn: PlayerColor,
): (AnalysisLine & { isBound: boolean }) | null {
  if (!line.startsWith('info ') || !line.includes(' score ')) {
    return null;
  }

  const depthMatch = line.match(/\bdepth\s+(\d+)/);
  if (!depthMatch) return null;

  const multipvMatch = line.match(/\bmultipv\s+(\d+)/);
  const cpMatch = line.match(/\bscore\s+cp\s+(-?\d+)/);
  const mateMatch = line.match(/\bscore\s+mate\s+(-?\d+)/);
  if (!cpMatch && !mateMatch) return null;

  const pvMatch = line.match(/\bpv\s+(.+)$/);
  const isBound = /\b(upperbound|lowerbound)\b/.test(line);

  // Stockfish reports scores from the side-to-move's perspective; flip for Black to keep White's perspective.
  const sign = turn === 'w' ? 1 : -1;
  const score: EvalScore & { mate: number | null } = mateMatch
    ? { cp: 0, mate: Number(mateMatch[1]) * sign }
    : { cp: Number(cpMatch![1]) * sign, mate: null };

  return {
    multipv: multipvMatch ? Number(multipvMatch[1]) : 1,
    depth: Number(depthMatch[1]),
    score,
    pv: pvMatch ? pvMatch[1].trim().split(/\s+/) : [],
    isBound,
  };
}

function parseBestMoveLine(line: string): { bestMove: string | null; ponder: string | null } | null {
  const match = line.match(/^bestmove\s+(\S+)(?:\s+ponder\s+(\S+))?/);
  if (!match) return null;
  return {
    bestMove: match[1] === '(none)' ? null : match[1],
    ponder: match[2] && match[2] !== '(none)' ? match[2] : null,
  };
}

export class StockfishWorker {
  private worker: Worker | null = null;
  private initPromise: Promise<void> | null = null;
  private listeners = new Set<LineListener>();
  private commandQueue: Promise<unknown> = Promise.resolve();
  private currentMultiPv = 1;
  private activeAnalysisActive = false;

  /** Initializes the single-threaded Stockfish WASM Web Worker and completes the UCI handshake. */
  async init(workerUrl: string = DEFAULT_STOCKFISH_WORKER_URL): Promise<void> {
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      if (typeof Worker === 'undefined') {
        throw new Error('Web Workers are not supported in this environment.');
      }

      const worker = new Worker(workerUrl);
      this.worker = worker;

      worker.onmessage = (event: MessageEvent) => {
        const raw = typeof event.data === 'string' ? event.data : String(event.data ?? '');
        for (const subLine of raw.split(/\r?\n/)) {
          const line = subLine.trim();
          if (!line) continue;
          for (const listener of [...this.listeners]) {
            listener(line);
          }
        }
      };

      worker.onerror = (event: ErrorEvent) => {
        console.error('Stockfish worker error:', event.message || event);
      };

      await this.sendAndWait('uci', (line) => line === 'uciok');
      await this.waitReady();
    })().catch((err) => {
      this.dispose();
      throw err;
    });

    return this.initPromise;
  }

  /** Sets Stockfish UCI Skill Level (clamped to 0–20) for adjustable bot strength. */
  async setSkillLevel(level: number): Promise<void> {
    this.ensureInitialized();
    const clamped = Math.max(0, Math.min(20, Math.round(level)));
    return this.enqueue(async () => {
      this.send('setoption name UCI_LimitStrength value false');
      this.send(`setoption name Skill Level value ${clamped}`);
      await this.waitReady();
    });
  }

  /** Configures Stockfish for full engine strength (Skill Level 20, no strength limit). */
  async setFullStrength(): Promise<void> {
    this.ensureInitialized();
    return this.enqueue(async () => {
      this.send('setoption name UCI_LimitStrength value false');
      this.send('setoption name Skill Level value 20');
      await this.waitReady();
    });
  }

  /** Analyzes a FEN position and resolves with best move, PV lines, and White-perspective scores. */
  async analyzePosition(fen: string, options: AnalyzeOptions = {}): Promise<PositionAnalysis> {
    this.ensureInitialized();

    // Interrupt any active search before queueing the next one so the queue advances promptly.
    if (this.activeAnalysisActive) {
      this.send('stop');
    }

    const depth = Math.max(1, Math.round(options.depth ?? DEFAULT_ANALYSIS_DEPTH));
    const multiPv = Math.max(1, Math.round(options.multiPv ?? 1));
    const movetimeMs = options.movetimeMs;

    return this.enqueue(async () => {
      if (this.currentMultiPv !== multiPv) {
        this.send(`setoption name MultiPV value ${multiPv}`);
        this.currentMultiPv = multiPv;
        await this.waitReady();
      }

      const turn = sideToMoveFromFen(fen);
      const linesByPv = new Map<number, AnalysisLine & { isBound: boolean }>();

      this.activeAnalysisActive = true;
      try {
        const result = await new Promise<{ bestMove: string | null; ponder: string | null }>(
          (resolve, reject) => {
            const listener: LineListener = (line) => {
              const info = parseInfoLine(line, turn);
              if (info) {
                const prev = linesByPv.get(info.multipv);
                const shouldReplace =
                  !prev ||
                  info.depth > prev.depth ||
                  (info.depth === prev.depth && (!info.isBound || prev.isBound));
                if (shouldReplace) {
                  linesByPv.set(info.multipv, info);
                }
                return;
              }

              const best = parseBestMoveLine(line);
              if (best) {
                this.listeners.delete(listener);
                resolve(best);
              }
            };

            if (!this.worker) {
              reject(new Error('Stockfish worker was disposed during analysis.'));
              return;
            }

            this.listeners.add(listener);
            this.send(`position fen ${fen}`);
            if (movetimeMs !== undefined && movetimeMs > 0) {
              this.send(`go movetime ${Math.round(movetimeMs)}`);
            } else {
              this.send(`go depth ${depth}`);
            }
          },
        );

        const lines: AnalysisLine[] = [...linesByPv.values()]
          .sort((a, b) => a.multipv - b.multipv)
          .map(({ isBound: _isBound, ...rest }) => rest);

        const topLine = lines[0];
        return {
          fen,
          bestMove: result.bestMove,
          ponder: result.ponder,
          depth: topLine?.depth ?? 0,
          score: topLine?.score ?? { cp: 0, mate: null },
          pv: topLine?.pv ?? [],
          lines,
        };
      } finally {
        this.activeAnalysisActive = false;
      }
    });
  }

  /** Stops the current search, if any. */
  stop(): void {
    if (this.worker && this.activeAnalysisActive) {
      this.send('stop');
    }
  }

  /** Terminates the Web Worker and resets internal state. */
  dispose(): void {
    this.listeners.clear();
    this.activeAnalysisActive = false;
    this.currentMultiPv = 1;
    this.initPromise = null;
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }

  private ensureInitialized(): void {
    if (!this.worker) {
      throw new Error('StockfishWorker is not initialized. Call init() first.');
    }
  }

  private send(command: string): void {
    this.ensureInitialized();
    this.worker!.postMessage(command);
  }

  private waitReady(): Promise<void> {
    return this.sendAndWait('isready', (line) => line === 'readyok').then(() => undefined);
  }

  private sendAndWait(command: string, matcher: (line: string) => boolean): Promise<string> {
    return new Promise((resolve, reject) => {
      if (!this.worker) {
        reject(new Error('StockfishWorker is not initialized. Call init() first.'));
        return;
      }

      const listener: LineListener = (line) => {
        if (matcher(line)) {
          this.listeners.delete(listener);
          resolve(line);
        }
      };

      this.listeners.add(listener);
      this.worker.postMessage(command);
    });
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.commandQueue.then(task, task);
    this.commandQueue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
}

const defaultInstance = new StockfishWorker();

export const init = (workerUrl?: string): Promise<void> => defaultInstance.init(workerUrl);
export const setSkillLevel = (level: number): Promise<void> => defaultInstance.setSkillLevel(level);
export const setFullStrength = (): Promise<void> => defaultInstance.setFullStrength();
export const analyzePosition = (
  fen: string,
  options?: AnalyzeOptions,
): Promise<PositionAnalysis> => defaultInstance.analyzePosition(fen, options);
export const dispose = (): void => defaultInstance.dispose();

export { StockfishWorker as StockfishService };
