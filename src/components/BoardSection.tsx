import { useMemo } from 'react';
import { Chessboard } from 'react-chessboard';
import type { Arrow } from 'react-chessboard';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FlipVertical2,
  Lightbulb,
  RotateCcw,
  Undo2,
  X,
} from 'lucide-react';
import type {
  CoachInsight,
  EngineScore,
  GameMode,
  GameOverInfo,
  MoveRecord,
  OnlineRoomState,
  PlayerColor,
} from '../types/chess';
import { CLASSIFICATION_META, getCapturedPieces, getEloLabel, PIECE_UNICODE } from '../utils/chessHelpers';
import { EvalBar } from './EvalBar';
import { OnlineRoomBar } from './OnlineRoomBar';

interface BoardSectionProps {
  mode: GameMode;
  botElo: number;
  playerColor: PlayerColor;
  orientation: 'white' | 'black';
  displayFen: string;
  turn: PlayerColor;
  isViewingLatest: boolean;
  moves?: MoveRecord[];
  viewPly: number;
  totalPlies: number;
  isBotThinking: boolean;
  isEvaluating: boolean;
  score: EngineScore;
  gameOver: GameOverInfo | null;
  selectedSquare: string | null;
  legalTargets: Set<string>;
  captureTargets: Set<string>;
  lastMoveHighlight: { from: string; to: string } | null;
  checkSquare: string | null;
  highlightedKeySquare: string | null;
  previewActive: boolean;
  previewStep: number;
  previewTotal: number;
  previewArrow: Arrow | null;
  openingArrows?: Arrow[];
  isBookMove?: boolean;
  previewMoveSan: string | null;
  isCoachLoading: boolean;
  coachInsight: CoachInsight | null;
  activeMoveRecord: MoveRecord | null;
  roomState: OnlineRoomState;
  canUndo: boolean;
  onSquareClick: (square: string) => void;
  onPieceDrop: (source: string, target: string | null) => boolean;
  canDragPiece: (pieceColor: PlayerColor) => boolean;
  onNewGame: () => void;
  onFlipBoard: () => void;
  onUndo: () => void;
  onAskHint: () => void;
  onJumpToLive: () => void;
  onJumpToPly?: (ply: number) => void;
  onStepPreview: (delta: number) => void;
  onExitPreview: () => void;
  onCreateRoom: (color: PlayerColor) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onResignRoom: () => void;
  onResignGame?: () => void;
  onOpenDrawer: () => void;
  onSendQuestion: (q: string) => void;
  customArrows?: Arrow[];
  theme?: string;
}

const PRESET_CHIPS = [
  { label: 'Plan?', question: 'What is my main plan here?' },
  { label: 'Threats?', question: 'Any threats I should watch?' },
  { label: 'Improve?', question: 'Which piece needs improving?' },
];

export function BoardSection({
  mode,
  botElo,
  playerColor,
  orientation,
  displayFen,
  turn,
  isViewingLatest,
  moves = [],
  viewPly,
  totalPlies,
  isBotThinking,
  isEvaluating,
  score,
  gameOver,
  selectedSquare,
  legalTargets,
  captureTargets,
  lastMoveHighlight,
  checkSquare,
  highlightedKeySquare,
  previewActive,
  previewStep,
  previewTotal,
  previewArrow,
  openingArrows = [],
  isBookMove = false,
  previewMoveSan,
  isCoachLoading,
  coachInsight,
  activeMoveRecord,
  roomState,
  canUndo,
  onSquareClick,
  onPieceDrop,
  canDragPiece,
  onNewGame,
  onFlipBoard,
  onUndo,
  onAskHint,
  onJumpToLive,
  onJumpToPly,
  onStepPreview,
  onExitPreview,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onResignRoom,
  onResignGame,
  onOpenDrawer,
  onSendQuestion,
  customArrows = [],
  theme = 'Knightline Slate',
}: BoardSectionProps) {
  const captured = useMemo(() => getCapturedPieces(displayFen), [displayFen]);
  const isLiveOnlineMatch = (mode === "online" || mode === "pass") && !gameOver;

  const topColor: PlayerColor = orientation === 'white' ? 'b' : 'w';
  const bottomColor: PlayerColor = orientation === 'white' ? 'w' : 'b';

  const getPlayerLabel = (color: PlayerColor): string => {
    if (mode === 'pass') return color === 'w' ? 'White' : 'Black';
    if (mode === 'online') {
      if (roomState.assignedColor === color) return `You (${color === 'w' ? 'White' : 'Black'})`;
      return `Opponent (${color === 'w' ? 'White' : 'Black'})`;
    }
    if (color === playerColor) return `You (${color === 'w' ? 'White' : 'Black'})`;
    return `Bot · ${botElo} (${getEloLabel(botElo)})`;
  };

  const squareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};

    if (lastMoveHighlight) {
      styles[lastMoveHighlight.from] = {
        backgroundColor: 'rgba(245, 158, 11, 0.24)',
      };
      styles[lastMoveHighlight.to] = {
        backgroundColor: 'rgba(245, 158, 11, 0.34)',
      };
    }

    if (selectedSquare) {
      styles[selectedSquare] = {
        backgroundColor: 'rgba(245, 158, 11, 0.48)',
        boxShadow: 'inset 0 0 0 2px rgba(251, 191, 36, 0.9)',
      };
    }

    for (const sq of legalTargets) {
      styles[sq] = {
        ...(styles[sq] ?? {}),
        backgroundImage:
          'radial-gradient(circle, rgba(15, 23, 42, 0.38) 21%, transparent 23%)',
      };
    }

    for (const sq of captureTargets) {
      styles[sq] = {
        ...(styles[sq] ?? {}),
        backgroundImage:
          'radial-gradient(circle, transparent 58%, rgba(245, 158, 11, 0.78) 60%, rgba(245, 158, 11, 0.78) 72%, transparent 74%)',
      };
    }

    if (checkSquare) {
      styles[checkSquare] = {
        ...(styles[checkSquare] ?? {}),
        backgroundImage:
          'radial-gradient(circle, rgba(244, 63, 94, 0.85) 0%, rgba(244, 63, 94, 0.35) 55%, transparent 78%)',
      };
    }

    if (highlightedKeySquare && !isLiveOnlineMatch) {
      styles[highlightedKeySquare] = {
        ...(styles[highlightedKeySquare] ?? {}),
        boxShadow: 'inset 0 0 0 3px #22d3ee',
        backgroundColor: 'rgba(34, 211, 238, 0.24)',
      };
    }

if (isBookMove && lastMoveHighlight && !isLiveOnlineMatch) {
      const svg = "data:image/svg+xml;utf8,<svg xmlns='http://w3.org width='22' height='22' viewBox='0 0 24 24'><circle cx='12' cy='12' r='11' fill='%23d97706' stroke='%23fffbeb' stroke-width='2'/><path d='M7 7.5C7 6.7 7.7 6 8.5 6H11.5V17.5H8.5C7.7 17.5 7 18 7 18V7.5ZM17 7.5C17 6.7 16.3 6 15.5 6H12.5V17.5H15.5C16.3 17.5 17 18 17 18V7.5Z' fill='%23fffbeb'/></svg>";
      styles[lastMoveHighlight.to] = {
        ...(styles[lastMoveHighlight.to] ?? {}),
        backgroundColor: "rgba(217, 119, 6, 0.42)",
        boxShadow: "inset 0 0 0 3px #f59e0b",
        backgroundImage: `url("${svg}")`,
        backgroundRepeat: "no-repeat",
        backgroundPosition: "top 2px right 2px",
        backgroundSize: "20px 20px",
      };
    }
    if (previewArrow && !isLiveOnlineMatch) {
      styles[previewArrow.startSquare] = {
        ...(styles[previewArrow.startSquare] ?? {}),
        backgroundColor: "rgba(245, 158, 11, 0.55)",
        boxShadow: "inset 0 0 0 4px #fbbf24",
      };
      styles[previewArrow.endSquare] = {
        ...(styles[previewArrow.endSquare] ?? {}),
        backgroundColor: "rgba(56, 189, 248, 0.45)",
        boxShadow: "inset 0 0 0 4px #38bdf8",
      };
    } else if (openingArrows.length > 0 && !isLiveOnlineMatch) {
      styles[openingArrows[0].startSquare] = {
        ...(styles[openingArrows[0].startSquare] ?? {}),
        backgroundColor: "rgba(245, 158, 11, 0.35)",
        boxShadow: "inset 0 0 0 3px #f59e0b",
      };
    }
    return styles;
  }, [lastMoveHighlight, selectedSquare, legalTargets, captureTargets, checkSquare, highlightedKeySquare, isBookMove, previewArrow, openingArrows, isLiveOnlineMatch]);

  const arrows: Arrow[] = useMemo(() => {
    if (isLiveOnlineMatch) return [];
    if (previewArrow) return [previewArrow];
    if (openingArrows.length > 0) return openingArrows;
    return customArrows;
  }, [previewArrow, customArrows, isLiveOnlineMatch]);

  const renderPlayerStrip = (color: PlayerColor) => {
    const isActiveTurn = isViewingLatest && !previewActive && !gameOver && turn === color;
    const piecesTaken = color === 'w' ? captured.whiteCaptured : captured.blackCaptured;
    const materialAdv = color === 'w' ? captured.advantageWhite : -captured.advantageWhite;
    const opponentColor: PlayerColor = color === 'w' ? 'b' : 'w';
    const isThinkingHere = isBotThinking && color !== playerColor && (mode === 'coach' || mode === 'bot');

    return (
      <div className="flex items-center justify-between gap-2 px-1 py-1.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`h-3 w-3 rounded-sm border shrink-0 ${
              color === 'w' ? 'bg-slate-100 border-slate-300' : 'bg-slate-900 border-slate-500'
            }`}
            aria-hidden="true"
          />
          <span className="text-sm font-medium text-slate-100 truncate">
            {getPlayerLabel(color)}
          </span>
          {isThinkingHere && (
            <span className="text-xs text-amber-300 whitespace-nowrap animate-pulse">Thinking…</span>
          )}
          {!isThinkingHere && isActiveTurn && (
            <span className="text-xs text-slate-400 whitespace-nowrap">To move</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0 min-h-[20px]">
          <span
            className="text-xs leading-none tracking-tighter text-slate-300 max-w-[140px] truncate"
            aria-label="Captured pieces"
          >
            {piecesTaken.map((p) => PIECE_UNICODE[opponentColor][p]).join('')}
          </span>
          {materialAdv > 0 && (
            <span className="font-mono text-xs font-semibold text-slate-300 tabular-nums">
              +{materialAdv}
            </span>
          )}
        </div>
      </div>
    );
  };

  const classMeta = activeMoveRecord?.classification ? CLASSIFICATION_META[activeMoveRecord.classification] : null;

  return (
    <section className="flex-1 flex flex-col w-full min-w-0 h-full">
      <div className="shrink-0">
        {mode === 'online' && (
          <OnlineRoomBar
            roomState={roomState}
            onCreateRoom={onCreateRoom}
            onJoinRoom={onJoinRoom}
            onLeaveRoom={onLeaveRoom}
            onResignRoom={onResignRoom}
            isGameOver={Boolean(gameOver)}
          />
        )}
      </div>

      {/* Board Container — Fixed at the top on mobile */}
      <div className="flex flex-col w-full shrink-0">
        {/* Mobile horizontal evaluation bar */}
        {!isLiveOnlineMatch && (
          <div className="lg:hidden px-2 mb-0.5 shrink-0">
            <EvalBar score={score} orientation={orientation} layout="horizontal" isEvaluating={isEvaluating} />
          </div>
        )}

        <div className="flex items-stretch gap-3 w-full">
          {!isLiveOnlineMatch && (
            <div className="hidden lg:flex shrink-0">
              <EvalBar score={score} orientation={orientation} layout="vertical" isEvaluating={isEvaluating} />
            </div>
          )}

          <div className={`w-full max-w-[min(calc(100vw-24px),calc(100dvh-285px))] ${mode === 'coach' || mode === 'bot' || mode === 'online' ? 'lg:max-w-[min(100%,calc(100dvh-295px),820px)]' : 'lg:max-w-[min(100%,calc(100dvh-250px),860px)]'} board-square-wrap mx-auto flex flex-col`}>
            <div className="mx-1 my-0.5 py-0.5 flex items-center gap-1.5 rounded-xl bg-slate-900/90 border border-slate-800 px-2 py-1"><div className="flex items-center gap-0.5 shrink-0"><button type="button" disabled={viewPly <= 0} onClick={() => onJumpToPly?.(0)} title="Start" className="h-6 w-6 flex items-center justify-center rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-200 cursor-pointer"><ChevronFirst className="h-3.5 w-3.5" /></button><button type="button" disabled={viewPly <= 0} onClick={() => onJumpToPly?.(Math.max(0, viewPly - 1))} title="Back" className="h-6 w-6 flex items-center justify-center rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-200 cursor-pointer"><ChevronLeft className="h-3.5 w-3.5" /></button><button type="button" disabled={viewPly >= totalPlies} onClick={() => onJumpToPly?.(Math.min(totalPlies, viewPly + 1))} title="Forward" className="h-6 w-6 flex items-center justify-center rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-200 cursor-pointer"><ChevronRight className="h-3.5 w-3.5" /></button><button type="button" disabled={viewPly >= totalPlies} onClick={() => onJumpToPly?.(totalPlies)} title="Latest" className="h-6 w-6 flex items-center justify-center rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-200 cursor-pointer"><ChevronLast className="h-3.5 w-3.5" /></button></div><div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar text-[11px] font-mono">{moves.length === 0 ? <span className="text-slate-500 px-1">Start position</span> : moves.map((m) => (<button key={m.ply} type="button" onClick={() => onJumpToPly?.(m.ply)} className={"shrink-0 px-1.5 py-0.5 rounded cursor-pointer " + (viewPly === m.ply ? "bg-amber-500/25 text-amber-300 font-bold" : "text-slate-300 hover:bg-slate-800")}>{m.color === "w" ? m.moveNumber + ". " : ""}{m.san}</button>))}</div></div>
            {renderPlayerStrip(topColor)}

            {/* Chessboard Container — stationary and full width */}
            <div className="relative w-full aspect-square overflow-hidden bg-slate-900 shrink-0">
              {isBookMove && lastMoveHighlight && !isLiveOnlineMatch && (() => { const sq = lastMoveHighlight.to; const f = sq.charCodeAt(0) - 97; const r = parseInt(sq[1], 10) - 1; const c = orientation === "white" ? f : 7 - f; const row = orientation === "white" ? 7 - r : r; return (<div aria-label="Book move" className="pointer-events-none absolute z-20 flex items-center justify-center rounded-full bg-amber-500 text-slate-950 shadow-md ring-2 ring-amber-100" style={{ width: 22, height: 22, left: `calc(${c * 12.5}% + 12.5% - 24px)`, top: `calc(${row * 12.5}% + 2px)` }}><svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current"><path d="M6 5.5A2.5 2.5 0 0 1 8.5 3H11v16H8.5A2.5 2.5 0 0 0 6 21V5.5zm12 0A2.5 2.5 0 0 0 15.5 3H13v16h2.5a2.5 2.5 0 0 1 2.5 2V5.5z"/></svg></div>); })()}
              <Chessboard
                options={{
                  id: 'knightline-board',
                  position: displayFen,
                  boardOrientation: orientation,
                  allowDragging: !previewActive && isViewingLatest && !gameOver && !isBotThinking,
                  allowDrawingArrows: true,
                  showNotation: true,
                  animationDurationInMs: 320,
                  arrows,
                  squareStyles,
                  darkSquareStyle: { backgroundColor: '#426072' },
                  lightSquareStyle: { backgroundColor: '#e5e7eb' },
                  darkSquareNotationStyle: {
                    color: '#e5e7eb',
                    fontFamily: 'JetBrains Mono, monospace',
                    fontSize: '11px',
                    fontWeight: 600,
                  },
                  lightSquareNotationStyle: {
                    color: '#334c5c',
                    fontFamily: 'JetBrains Mono, monospace',
                    fontSize: '11px',
                    fontWeight: 600,
                  },
                  dropSquareStyle: {
                    boxShadow: 'inset 0 0 0 3px #f59e0b',
                  },
                  boardStyle: {
                    borderRadius: '0px',
                  },
                  canDragPiece: ({ piece }) => {
                    const color = piece.pieceType.startsWith('w') ? 'w' : 'b';
                    return canDragPiece(color);
                  },
                  onPieceDrop: ({ sourceSquare, targetSquare }) =>
                    onPieceDrop(sourceSquare, targetSquare),
                  onSquareClick: ({ square }) => onSquareClick(square),
                }}
              />

              {/* End of Game Banner Overlay */}
              {gameOver && !previewActive && isViewingLatest && (
                <div className="absolute inset-x-3 bottom-3 sm:inset-x-6 sm:bottom-6 rounded-xl border border-slate-600/80 bg-slate-950/92 backdrop-blur-md p-4 shadow-2xl flex flex-wrap items-center justify-between gap-3 z-10">
                  <div>
                    <h2 className="text-base font-bold text-slate-50">{gameOver.title}</h2>
                    <p className="text-xs text-slate-300 mt-0.5">{gameOver.reason}</p>
                  </div>
                  <button
                    type="button"
                    onClick={onNewGame}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-amber-500 px-4 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Play Again
                  </button>
                </div>
              )}
            </div>

            {renderPlayerStrip(bottomColor)}
          </div>
        </div>
      </div>

      {/* Action and Coach Bars — Scrollable area below board on mobile */}
      <div className="flex-1 min-h-0 overflow-y-auto pb-24 lg:overflow-visible lg:pb-0">
        {/* Compact single-row action bar */}
        <div className="flex items-center gap-2 px-2.5 py-1.5 shrink-0 overflow-x-auto no-scrollbar">
          <button
            onClick={onNewGame}
            className="flex-1 min-w-[70px] flex flex-col items-center justify-center gap-1 py-1.5 lg:py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white"
          >
            <RotateCcw className="h-4 w-4" />
            <span className="text-[10px] font-medium">New</span>
          </button>
          <button
            onClick={onFlipBoard}
            className="flex-1 min-w-[70px] flex flex-col items-center justify-center gap-1 py-1.5 lg:py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white"
          >
            <FlipVertical2 className="h-4 w-4" />
            <span className="text-[10px] font-medium">Flip</span>
          </button>
          <button
            disabled={!canUndo}
            onClick={onUndo}
            className="flex-1 min-w-[70px] flex flex-col items-center justify-center gap-1 py-1.5 lg:py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white disabled:opacity-30"
          >
            <Undo2 className="h-4 w-4" />
            <span className="text-[10px] font-medium">Undo</span>
          </button>
          {(mode === 'coach' || mode === 'bot' || mode === 'pass' || mode === 'online') && !gameOver && totalPlies > 0 && (<button type="button" onClick={onResignGame} className="flex-1 min-w-[70px] flex flex-col items-center justify-center gap-1 py-1.5 lg:py-2 rounded-xl bg-rose-950/80 border border-rose-800/70 text-rose-200 hover:bg-rose-900/80 cursor-pointer"><span className="text-xs font-bold leading-none">🏳</span><span className="text-[10px] font-medium">Resign</span></button>)}
          {!isLiveOnlineMatch && (
            <button
              disabled={isCoachLoading || Boolean(gameOver)}
              onClick={onAskHint}
              className="flex-1 min-w-[70px] flex flex-col items-center justify-center gap-1 py-1.5 lg:py-2 rounded-xl bg-amber-500 text-slate-950 font-semibold"
            >
              <Lightbulb className="h-4 w-4" />
              <span className="text-[10px]">{isCoachLoading ? '...' : 'Hint'}</span>
            </button>
          )}
        </div>

        {/* Docked 2-line bottom Coach Bar — fixed to bottom on mobile, static on desktop */}
        {!isLiveOnlineMatch && (
        <div
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 min-h-[56px] px-3.5 pt-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] rounded-t-2xl bg-slate-900/95 border-t border-slate-800 backdrop-blur-md flex flex-col gap-1.5 cursor-pointer hover:bg-slate-800/80 transition-colors"
          onClick={onOpenDrawer}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenDrawer();
            }
          }}
          aria-label="Expand AI Coach drawer"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              {classMeta && (
                <span className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${classMeta.dotColor} bg-slate-950/50`}>
                  {classMeta.symbol}
                </span>
              )}
              <h4 className="text-sm font-bold text-slate-50 truncate">
                {isCoachLoading ? 'Coach is thinking...' : coachInsight?.headline || 'Ready for your move'}
              </h4>
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-400 shrink-0">
              AI COACH
              <ChevronUp className="h-3.5 w-3.5 text-amber-400 lg:hidden" aria-hidden="true" />
            </span>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            {PRESET_CHIPS.map((chip) => (
              <button
                key={chip.label}
                onClick={(e) => {
                  e.stopPropagation();
                  onSendQuestion(chip.question);
                }}
                className="shrink-0 px-3 py-1 rounded-full bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-300 hover:text-white"
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        )}

        {/* Historical/Preview Banner overlays in the scrollable area if active */}
        <div className="px-2.5 space-y-2 pb-4 lg:hidden">
          {previewActive && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2">
              <span className="text-xs text-amber-100 font-mono">Step {previewStep + 1}/{previewTotal}</span>
              <div className="flex gap-1">
                <button onClick={() => onStepPreview(-1)} className="h-8 w-8 flex items-center justify-center rounded-lg bg-slate-800 border border-slate-700"><ChevronLeft className="h-4 w-4" /></button>
                <button onClick={() => onStepPreview(1)} className="h-8 w-8 flex items-center justify-center rounded-lg bg-slate-800 border border-slate-700"><ChevronRight className="h-4 w-4" /></button>
                <button onClick={onExitPreview} className="px-2 text-xs font-medium bg-slate-800 border border-slate-700 rounded-lg">Exit</button>
              </div>
            </div>
          )}
          {!isViewingLatest && !previewActive && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs">
              <span className="text-slate-300">Move {viewPly} of {totalPlies}</span>
              <button onClick={onJumpToLive} className="text-amber-300 font-medium">Back to Live</button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
