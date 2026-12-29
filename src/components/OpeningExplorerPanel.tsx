import { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Swords,
  WifiOff,
} from 'lucide-react';
import { ECO_OPENINGS } from '../data/ecoOpenings';
import type { TargetOpeningLine } from '../hooks/useOpeningExplorer';
import { mergeLatestGames } from '../services/openingExplorer';
import type {
  MoveRecord,
  OpeningDatabase,
  OpeningExplorerData,
  OpeningGameRef,
  OpeningSubMode,
  OpeningTimeRange,
  PlayerColor,
} from '../types/chess';
import { OpeningSearchBox } from './OpeningSearchBox';

interface OpeningExplorerPanelProps {
  db: OpeningDatabase;
  timeRange: OpeningTimeRange;
  subMode: OpeningSubMode;
  drillColor: PlayerColor;
  targetLine: TargetOpeningLine | null;
  isTargetLineComplete: boolean;
  data: OpeningExplorerData | null;
  isLoading: boolean;
  moves: MoveRecord[];
  viewPly: number;
  loadedMasterGame: { id: string; title: string; pgn: string } | null;
  isLoadingGame: boolean;
  masterGameError: string | null;
  isExplaining: boolean;
  onChangeDb: (db: OpeningDatabase) => void;
  onChangeTimeRange: (range: OpeningTimeRange) => void;
  onChangeSubMode: (mode: OpeningSubMode) => void;
  onChangeDrillColor: (color: PlayerColor) => void;
  onRefresh: () => void;
  onJumpToPly: (ply: number) => void;
  onResetLine: () => void;
  onSelectOpeningLine: (opening: TargetOpeningLine) => void;
  onSelectTargetLine: (line: TargetOpeningLine | null) => void;
  onLoadMasterGame: (game: OpeningGameRef) => void;
  onStudyMasterMove?: (prompt: string) => void;
  onClearMasterGame: () => void;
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
  targetLine,
  isTargetLineComplete,
  data,
  isLoading,
  moves,
  viewPly,
  loadedMasterGame,
  isLoadingGame,
  masterGameError,
  isExplaining,
  onChangeDb,
  onChangeTimeRange,
  onChangeSubMode,
  onChangeDrillColor,
  onRefresh,
  onJumpToPly,
  onResetLine,
  onSelectOpeningLine,
  onSelectTargetLine,
  onLoadMasterGame,
  onStudyMasterMove,
  onClearMasterGame,
}: OpeningExplorerPanelProps) {
  const [openingFilter, setOpeningFilter] = useState('');
  const totalGames = data ? data.white + data.draws + data.black : 0;
  const latestGames = mergeLatestGames(data, 5);
  const openingEco = targetLine?.eco ?? data?.opening?.eco ?? null;
  const openingName =
    targetLine?.name ?? data?.opening?.name ?? (moves.length === 0 ? 'Starting Position' : 'Custom Position');

  const filteredOpenings = useMemo(() => {
    const q = openingFilter.trim().toLowerCase();
    if (q.length < 1) return ECO_OPENINGS;
    return ECO_OPENINGS.filter(
      (op) => op.eco.toLowerCase().includes(q) || op.name.toLowerCase().includes(q),
    );
  }, [openingFilter]);

  const handleToggleTraining = () => {
    if (subMode === 'drill') {
      onChangeSubMode('explore');
      return;
    }
    if (!targetLine && moves.length > 0) {
      onSelectTargetLine({
        eco: data?.opening?.eco,
        name: data?.opening?.name ?? 'Custom Line',
        moves: moves.map((m) => m.san),
      });
    }
    onChangeSubMode('drill');
  };

  return (
    <aside
      aria-label="Opening Explorer"
      className="flex flex-col bg-slate-900 overflow-hidden h-full lg:border-slate-800"
    >
      {/* Header: Search + Opening Name + DB/Range Controls + Train Button */}
      <div className="border-b border-slate-800 px-3 py-2.5 space-y-2 shrink-0">
        <OpeningSearchBox
          query={openingFilter}
          onQueryChange={setOpeningFilter}
          onSelectMoves={(sanMoves) => {
            const match = ECO_OPENINGS.find(
              (op) => op.moves.length === sanMoves.length && op.moves.every((m, i) => m === sanMoves[i]),
            );
            onSelectOpeningLine(
              match
                ? { eco: match.eco, name: match.name, moves: match.moves }
                : { name: sanMoves.join(' '), moves: sanMoves },
            );
          }}
          onSelectOpening={(op) => onSelectOpeningLine({ eco: op.eco, name: op.name, moves: op.moves })}
        />

        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <BookOpen className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
              {openingEco && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 font-mono text-[10px] font-bold text-amber-300">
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
              {data?.source === 'cache' && <span className="text-slate-500">· Cached</span>}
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

        {/* DB and Time Range Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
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

        {/* White / Black Color Selector + Train Selected Opening */}
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-950 p-0.5 border border-slate-800 shrink-0">
            <button
              type="button"
              onClick={() => onChangeDrillColor('w')}
              aria-pressed={drillColor === 'w'}
              className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                drillColor === 'w'
                  ? 'bg-slate-100 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              White
            </button>
            <button
              type="button"
              onClick={() => onChangeDrillColor('b')}
              aria-pressed={drillColor === 'b'}
              className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                drillColor === 'b'
                  ? 'bg-slate-700 text-slate-50 ring-1 ring-amber-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Black
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleTraining}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              subMode === 'drill'
                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
            }`}
          >
            <Swords className="h-3.5 w-3.5 shrink-0" />
            {subMode === 'drill' ? 'Stop Training' : 'Train Selected Opening'}
          </button>
        </div>

        {/* Selected line completion banner */}
        {isTargetLineComplete && targetLine && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300 min-w-0">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span className="truncate">Line complete: {targetLine.name}</span>
            </div>
            <button
              type="button"
              onClick={onResetLine}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 text-[11px] font-semibold text-emerald-200 shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" /> Retry
            </button>
          </div>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain slate-scroll divide-y divide-slate-800/80">
        {/* Loaded Master Game Controls */}
        {loadedMasterGame && (
          <div className="px-3 py-2.5 bg-slate-950/70 space-y-2">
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
            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                disabled={isExplaining || viewPly === 0}
                onClick={() => {
                  const cur = moves[viewPly - 1];
                  onStudyMasterMove?.(
                    `In the database game ${loadedMasterGame.title}, explain why ${cur?.san ?? 'the last move'} (move ${viewPly}) was played here, its strategic purpose, and what both sides are aiming for.`,
                  );
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-amber-500/15 border border-amber-500/40 hover:bg-amber-500/25 text-amber-300 text-[11px] font-semibold cursor-pointer disabled:opacity-40"
              >
                <Sparkles className="h-3 w-3 shrink-0" />
                Explain Move
              </button>
              <button
                type="button"
                disabled={isExplaining}
                onClick={() =>
                  onStudyMasterMove?.(
                    `Summarize the key strategic lessons, opening plan, and decisive turning point of the database game: ${loadedMasterGame.title}.`,
                  )
                }
                className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer disabled:opacity-40"
              >
                <BookOpen className="h-3 w-3 shrink-0" />
                Key Lessons
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Available Openings List */}
        <div className="px-3 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400 font-medium">
            <span>Available Openings ({filteredOpenings.length})</span>
            <span>Click to load &amp; lock</span>
          </div>
          <div className="max-h-72 overflow-y-auto space-y-1 pr-0.5 slate-scroll">
            {filteredOpenings.length === 0 ? (
              <p className="text-xs text-slate-500 py-3 text-center">
                No openings match &ldquo;{openingFilter}&rdquo;.
              </p>
            ) : (
              filteredOpenings.map((op) => {
                const isSelected =
                  targetLine?.name === op.name &&
                  targetLine.moves.length === op.moves.length;
                return (
                  <button
                    key={`${op.eco}-${op.name}`}
                    type="button"
                    onClick={() => onSelectOpeningLine({ eco: op.eco, name: op.name, moves: op.moves })}
                    className={`w-full flex items-start justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-amber-500/15 border-amber-500/50'
                        : 'bg-slate-950/60 hover:bg-slate-800/80 border-slate-800/70'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 font-mono text-[10px] font-bold text-amber-300 shrink-0">
                          {op.eco}
                        </span>
                        <span className="text-xs font-semibold text-slate-100 truncate">
                          {op.name}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                        {op.moves.join(' ')}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Latest Master Games */}
        <div className="px-3 py-2.5 space-y-2">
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
