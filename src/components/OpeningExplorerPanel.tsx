import {
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Swords,
  BookOpen,
  AlertTriangle,
  WifiOff,
  Loader2,
} from 'lucide-react';
import type {
  MoveRecord,
  OpeningDatabase,
  OpeningExplorerData,
  OpeningGameRef,
  OpeningSubMode,
  OpeningTimeRange,
  PlayerColor,
} from '../types/chess';
import { Chess } from 'chess.js';
import { mergeLatestGames } from '../services/openingExplorer';
import { OpeningSearchBox } from './OpeningSearchBox';

interface OpeningExplorerPanelProps {
  db: OpeningDatabase;
  timeRange: OpeningTimeRange;
  subMode: OpeningSubMode;
  drillColor: PlayerColor;
  data: OpeningExplorerData | null;
  isLoading: boolean;
  error: string | null;
  moves: MoveRecord[];
  viewPly: number;
  outOfBook: { playedSan: string; topMoves: string[] } | null;
  loadedMasterGame: { id: string; title: string; pgn: string } | null;
  isLoadingGame: boolean;
  masterGameError: string | null;
  isExplaining: boolean;
  onChangeDb: (db: OpeningDatabase) => void;
  onChangeTimeRange: (range: OpeningTimeRange) => void;
  onChangeSubMode: (mode: OpeningSubMode) => void;
  onChangeDrillColor: (color: PlayerColor) => void;
  onRefresh: () => void;
  onPlayMoveUci: (uci: string) => void;
  onJumpToPly: (ply: number) => void;
  onResetLine: () => void;
  onRetryOutOfBook: () => void;
  onDismissOutOfBook?: () => void;
  onLoadMasterGame: (game: OpeningGameRef) => void;
  onStudyMasterMove?: (prompt: string) => void;
  onClearMasterGame: () => void;
  onPlayVsBotFromHere: (targetMode: 'bot' | 'coach') => void;
  onExplainOpeningIdeas: () => void;
}

function formatGameCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function OpeningExplorerPanel({
  db,
  timeRange,
  subMode,
  drillColor,
  data,
  isLoading,
  error,
  moves,
  viewPly,
  outOfBook,
  loadedMasterGame,
  isLoadingGame,
  masterGameError,
  isExplaining,
  onChangeDb,
  onChangeTimeRange,
  onChangeSubMode,
  onChangeDrillColor,
  onRefresh,
  onPlayMoveUci,
  onJumpToPly,
  onResetLine,
  onRetryOutOfBook,
  onDismissOutOfBook,
  onLoadMasterGame,
  onStudyMasterMove,
  onClearMasterGame,
  onPlayVsBotFromHere,
  onExplainOpeningIdeas,
}: OpeningExplorerPanelProps) {
  const totalGames = data ? data.white + data.draws + data.black : 0;
  const latestGames = mergeLatestGames(data, 5);
  const openingEco = data?.opening?.eco ?? null;
  const openingName = data?.opening?.name ?? (moves.length === 0 ? 'Starting Position' : 'Custom Position');

  const handleSelectOpeningLine = (sanMoves: string[]) => {
    onResetLine();
    const sim = new Chess();
    sanMoves.forEach((san, idx) => {
      const m = sim.move(san);
      if (m) {
        const uci = m.from + m.to + (m.promotion ?? "");
        setTimeout(() => onPlayMoveUci(uci), idx * 35);
      }
    });
  };

  return (
    <aside
      aria-label="Opening Explorer"
      className="flex flex-col bg-slate-900 overflow-hidden h-full lg:rounded-2xl lg:border lg:border-slate-800"
    >
      {/* Header: ECO Badge + Opening Name + Refresh */}
      <div className="border-b border-slate-800 px-3.5 py-3 space-y-2.5 shrink-0">
        <OpeningSearchBox onSelectMoves={handleSelectOpeningLine} />
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <BookOpen className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
              {openingEco && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 font-mono text-[11px] font-bold text-amber-300">
                  {openingEco}
                </span>
              )}
              <h2 className="text-sm font-bold text-slate-50 truncate">{openingName}</h2>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <span className="font-mono tabular-nums">{formatGameCount(totalGames)} games</span>
              {data?.source === 'offline' && (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <WifiOff className="h-3 w-3" /> Offline fallback
                </span>
              )}
              {data?.source === 'cache' && (
                <span className="text-slate-500">· Cached</span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            title="Refresh latest Lichess data"
            aria-label="Refresh opening data"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Mode, DB, and Time Range Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Explore vs Drill */}
          <div className="inline-flex rounded-lg bg-slate-950 p-0.5 border border-slate-800">
            <button
              type="button"
              onClick={() => onChangeSubMode('explore')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                subMode === 'explore' ? 'bg-slate-800 text-amber-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Explore
            </button>
            <button
              type="button"
              onClick={() => onChangeSubMode('drill')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                subMode === 'drill' ? 'bg-slate-800 text-amber-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Drill
            </button>
          </div>

          {/* Masters vs Lichess */}
          <div className="inline-flex rounded-lg bg-slate-950 p-0.5 border border-slate-800">
            <button
              type="button"
              onClick={() => onChangeDb('masters')}
              className={`px-2 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                db === 'masters' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Masters
            </button>
            <button
              type="button"
              onClick={() => onChangeDb('lichess')}
              className={`px-2 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                db === 'lichess' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Lichess
            </button>
          </div>

          {/* All Time vs 2020-2026 */}
          <div className="inline-flex rounded-lg bg-slate-950 p-0.5 border border-slate-800">
            <button
              type="button"
              onClick={() => onChangeTimeRange('all')}
              className={`px-2 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                timeRange === 'all' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All Time
            </button>
            <button
              type="button"
              onClick={() => onChangeTimeRange('recent')}
              className={`px-2 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                timeRange === 'recent' ? 'bg-slate-800 text-emerald-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              2020–2026
            </button>
          </div>
        </div>

        {/* Drill Color Selector */}
        {subMode === 'drill' && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/70 border border-slate-800 px-2.5 py-1.5">
            <span className="text-[11px] font-medium text-slate-400">Practice as:</span>
            <div className="inline-flex gap-1">
              <button
                type="button"
                onClick={() => onChangeDrillColor('w')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                  drillColor === 'w'
                    ? 'bg-slate-100 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                White
              </button>
              <button
                type="button"
                onClick={() => onChangeDrillColor('b')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                  drillColor === 'b'
                    ? 'bg-slate-700 text-slate-50 ring-1 ring-amber-400'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                Black
              </button>
            </div>
          </div>
        )}

        {/* Quick Actions: Play vs Bot / Coach + Explain Opening Ideas */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPlayVsBotFromHere('bot')}
            className="flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer whitespace-nowrap truncate"
          >
            <Swords className="h-3.5 w-3.5 shrink-0" />
            Play vs Bot from here
          </button>
          <button
            type="button"
            onClick={onExplainOpeningIdeas}
            disabled={isExplaining}
            className="shrink-0 inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            {isExplaining ? 'Thinking…' : 'Ideas'}
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain slate-scroll divide-y divide-slate-800/80">
        {outOfBook && (<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4" role="dialog" aria-modal="true"><div className="w-full max-w-sm rounded-2xl border border-amber-500/40 bg-slate-900 p-5 shadow-2xl space-y-4"><div className="flex items-start gap-3"><div className="h-10 w-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0"><AlertTriangle className="h-5 w-5 text-amber-400" /></div><div className="space-y-1 min-w-0"><h3 className="text-sm font-bold text-slate-50">{loadedMasterGame ? "Deviated from Database Game" : "Out of Opening Book"}</h3><p className="text-xs text-slate-300 leading-relaxed">Your move <span className="font-mono font-bold text-amber-300">{outOfBook.playedSan}</span> leaves the established {db === "masters" ? "Masters" : "Lichess"} theory line.</p></div></div>{outOfBook.topMoves.length > 0 && (<div className="rounded-xl bg-slate-950/80 border border-slate-800 px-3 py-2 text-xs"><span className="text-slate-400">Main theory continuations: </span><span className="font-mono font-semibold text-emerald-300">{outOfBook.topMoves.join(", ")}</span></div>)}<div className="flex items-center gap-2 pt-1"><button type="button" onClick={onRetryOutOfBook} className="flex-1 py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer">Undo &amp; Return to Line</button><button type="button" onClick={() => onDismissOutOfBook?.()} className="py-2 px-3 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer">Continue</button></div></div></div>)}
        {/* Loaded Master Game Controls */}
        {loadedMasterGame && (
          <div className="px-3.5 py-2.5 bg-slate-950/70 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-amber-300 truncate">
                {loadedMasterGame.title}
              </span>
              <button
                type="button"
                onClick={onClearMasterGame}
                className="text-[10px] text-slate-400 hover:text-slate-200 shrink-0 cursor-pointer"
              >
                Exit Game
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={viewPly <= 0}
                onClick={() => onJumpToPly(viewPly - 1)}
                className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-100 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <span className="text-[11px] font-mono text-slate-400 px-2">
                {viewPly}/{moves.length}
              </span>
              <button
                type="button"
                disabled={viewPly >= moves.length}
                onClick={() => onJumpToPly(viewPly + 1)}
                className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-100 cursor-pointer"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-1.5 pt-1"><button type="button" disabled={isExplaining || viewPly === 0} onClick={() => { const cur = moves[viewPly - 1]; onStudyMasterMove?.("In the database game " + loadedMasterGame.title + ", explain why " + (cur?.san ?? "the last move") + " (move " + viewPly + ") was played here, its strategic purpose, and what both sides are aiming for."); }} className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-amber-500/15 border border-amber-500/40 hover:bg-amber-500/25 text-amber-300 text-[11px] font-semibold cursor-pointer disabled:opacity-40"><Sparkles className="h-3 w-3 shrink-0" />Explain Move</button><button type="button" disabled={isExplaining} onClick={() => onStudyMasterMove?.("Summarize the key strategic lessons, opening plan, and decisive turning point of the database game: " + loadedMasterGame.title + ".")} className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer disabled:opacity-40"><BookOpen className="h-3 w-3 shrink-0" />Key Lessons</button></div>
          </div>
        )}

        {/* Move List Table */}
        <div className="px-3.5 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400 font-medium">
            <span>Move</span>
            <span>Games · Win / Draw / Loss</span>
          </div>

          {error && (
            <p className="text-xs text-rose-300 py-2" role="alert">
              {error}
            </p>
          )}

          {isLoading && !data ? (
            <div className="space-y-2 py-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-8 rounded-lg bg-slate-800/70 animate-pulse" />
              ))}
            </div>
          ) : (data?.moves ?? []).length > 0 ? (
            <div className="space-y-1">
              {(data?.moves ?? []).map((m) => {
                const mTotal = m.white + m.draws + m.black;
                const wPct = mTotal > 0 ? (m.white / mTotal) * 100 : 33.3;
                const dPct = mTotal > 0 ? (m.draws / mTotal) * 100 : 33.3;
                const bPct = mTotal > 0 ? (m.black / mTotal) * 100 : 33.4;
                const popPct = totalGames > 0 ? Math.round((mTotal / totalGames) * 100) : 0;

                return (
                  <button
                    key={m.uci}
                    type="button"
                    onClick={() => onPlayMoveUci(m.uci)}
                    className="w-full flex items-center gap-2 rounded-lg bg-slate-950/60 hover:bg-slate-800/80 border border-slate-800/70 px-2.5 py-1.5 text-left transition-colors cursor-pointer"
                  >
                    <span className="font-mono text-xs font-bold text-slate-100 w-12 shrink-0">
                      {m.san}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 w-16 shrink-0 tabular-nums">
                      {formatGameCount(mTotal)} ({popPct}%)
                    </span>
                    <div
                      className="flex-1 h-2.5 rounded-full overflow-hidden flex bg-slate-800 border border-slate-700/60"
                      title={`White ${Math.round(wPct)}% · Draw ${Math.round(dPct)}% · Black ${Math.round(bPct)}%`}
                    >
                      <div className="h-full bg-slate-100" style={{ width: `${wPct}%` }} />
                      <div className="h-full bg-slate-400" style={{ width: `${dPct}%` }} />
                      <div className="h-full bg-slate-800" style={{ width: `${bPct}%` }} />
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-500 py-3 text-center">
              No moves found in this database for this position.
            </p>
          )}
        </div>

        {/* Latest Master Games */}
        <div className="px-3.5 py-3 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-300">Latest Master Games</h3>
            {isLoadingGame && <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />}
          </div>
          {masterGameError && (
            <p className="text-[11px] text-rose-300" role="alert">
              {masterGameError}
            </p>
          )}
          {latestGames.length === 0 ? (
            <p className="text-[11px] text-slate-500">
              {db === 'masters'
                ? 'No recent master games listed for this position.'
                : 'Switch to Masters database to browse recent master games.'}
            </p>
          ) : (
            <div className="space-y-1.5">
              {latestGames.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onLoadMasterGame(g)}
                  disabled={isLoadingGame}
                  className="w-full rounded-lg border border-slate-800/80 bg-slate-950/60 hover:bg-slate-800/80 px-2.5 py-2 text-left transition-colors cursor-pointer disabled:opacity-50"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-200 truncate">
                      {g.white.name} ({g.white.rating}) vs {g.black.name} ({g.black.rating})
                    </span>
                    <span className="font-mono text-[10px] text-slate-500 shrink-0">
                      {g.month ? `${g.year}-${g.month}` : g.year}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Result:{' '}
                    <span className="font-semibold text-slate-200">
                      {g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½'}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
