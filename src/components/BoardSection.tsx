import { useMemo } from 'react';
import { Chessboard } from 'react-chessboard';
import type { Arrow } from 'react-chessboard';
import {
  ChevronLeft,
  ChevronRight,
  FlipVertical2,
  Lightbulb,
  RotateCcw,
  Undo2,
  X,
} from 'lucide-react';
import type {
  EngineScore,
  GameMode,
  GameOverInfo,
  OnlineRoomState,
  PlayerColor,
} from '../types/chess';
import { getCapturedPieces, getEloLabel, PIECE_UNICODE } from '../utils/chessHelpers';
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
  previewMoveSan: string | null;
  isCoachLoading: boolean;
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
  onStepPreview: (delta: number) => void;
  onExitPreview: () => void;
  onCreateRoom: (color: PlayerColor) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onResignRoom: () => void;
}

export function BoardSection({
  mode,
  botElo,
  playerColor,
  orientation,
  displayFen,
  turn,
  isViewingLatest,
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
  previewMoveSan,
  isCoachLoading,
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
  onStepPreview,
  onExitPreview,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onResignRoom,
}: BoardSectionProps) {
  const captured = useMemo(() => getCapturedPieces(displayFen), [displayFen]);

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

    if (highlightedKeySquare) {
      styles[highlightedKeySquare] = {
        ...(styles[highlightedKeySquare] ?? {}),
        boxShadow: 'inset 0 0 0 3px #22d3ee',
        backgroundColor: 'rgba(34, 211, 238, 0.24)',
      };
    }

    return styles;
  }, [lastMoveHighlight, selectedSquare, legalTargets, captureTargets, checkSquare, highlightedKeySquare]);

  const arrows: Arrow[] = useMemo(() => (previewArrow ? [previewArrow] : []), [previewArrow]);

  const renderPlayerStrip = (color: PlayerColor) => {
    const isActiveTurn = isViewingLatest && !previewActive && !gameOver && turn === color;
    const piecesTaken = color === 'w' ? captured.whiteCaptured : captured.blackCaptured;
    const materialAdv = color === 'w' ? captured.advantageWhite : -captured.advantageWhite;
    const opponentColor: PlayerColor = color === 'w' ? 'b' : 'w';
    const isThinkingHere = isBotThinking && color !== playerColor && (mode === 'coach' || mode === 'bot');

    return (
      <div className="flex items-center justify-between gap-2 px-1 py-1.5">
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
            <span className="text-xs text-amber-300 whitespace-nowrap">Thinking…</span>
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

  return (
    <section className="flex flex-col gap-2.5 w-full min-w-0">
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

      {/* Mobile horizontal evaluation bar */}
      <div className="lg:hidden px-0.5">
        <EvalBar score={score} orientation={orientation} layout="horizontal" isEvaluating={isEvaluating} />
      </div>

      {/* Board + Desktop vertical EvalBar */}
      <div className="flex items-stretch gap-3 w-full">
        <div className="hidden lg:flex">
          <EvalBar score={score} orientation={orientation} layout="vertical" isEvaluating={isEvaluating} />
        </div>

        <div className="flex-1 min-w-0 flex flex-col">
          {renderPlayerStrip(topColor)}

          {/* Chessboard Container — full width on mobile portrait, crisp square */}
          <div className="relative w-full aspect-square rounded-xl overflow-hidden border border-slate-700/80 shadow-2xl shadow-black/40 bg-slate-900">
            <Chessboard
              options={{
                id: 'knightline-board',
                position: displayFen,
                boardOrientation: orientation,
                allowDragging: !previewActive && isViewingLatest && !gameOver && !isBotThinking,
                allowDrawingArrows: true,
                showNotation: true,
                animationDurationInMs: 180,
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
              <div className="absolute inset-x-3 bottom-3 sm:inset-x-6 sm:bottom-6 rounded-xl border border-slate-600/80 bg-slate-950/92 backdrop-blur-md p-4 shadow-2xl flex flex-wrap items-center justify-between gap-3">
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

      {/* Preview Mode Strip when stepping through Suggested Better Line */}
      {previewActive && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2">
          <div className="flex items-center gap-2 text-xs text-amber-100">
            <span className="font-semibold">Previewing line</span>
            <span className="text-amber-500/60" aria-hidden="true">·</span>
            <span className="font-mono">
              Step {previewStep + 1}/{previewTotal}
              {previewMoveSan ? ` (${previewMoveSan})` : ''}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={previewStep <= 0}
              onClick={() => onStepPreview(-1)}
              aria-label="Previous preview move"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-500/35 bg-slate-900 text-amber-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={previewStep >= previewTotal - 1}
              onClick={() => onStepPreview(1)}
              aria-label="Next preview move"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-500/35 bg-slate-900 text-amber-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onExitPreview}
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-slate-900 border border-slate-700 px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Exit
            </button>
          </div>
        </div>
      )}

      {/* Historical Position Banner */}
      {!isViewingLatest && !previewActive && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs">
          <span className="text-slate-300">
            Reviewing move <span className="font-mono text-slate-100">{viewPly}</span> of{' '}
            <span className="font-mono text-slate-100">{totalPlies}</span>
          </span>
          <button
            type="button"
            onClick={onJumpToLive}
            className="min-h-[34px] rounded-lg bg-slate-800 px-3 font-medium text-amber-300 hover:bg-slate-700 transition-colors cursor-pointer"
          >
            Back to Live
          </button>
        </div>
      )}

      {/* Quick Action Bar — >= 44px touch targets for Android portrait */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={onNewGame}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3.5 text-sm font-medium text-slate-200 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        >
          <RotateCcw className="h-4 w-4 text-slate-400" />
          New Game
        </button>

        <button
          type="button"
          onClick={onFlipBoard}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3.5 text-sm font-medium text-slate-200 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        >
          <FlipVertical2 className="h-4 w-4 text-slate-400" />
          Flip Board
        </button>

        {mode !== 'online' && (
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3.5 text-sm font-medium text-slate-200 hover:bg-slate-800 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <Undo2 className="h-4 w-4 text-slate-400" />
            Undo
          </button>
        )}

        <button
          type="button"
          disabled={isCoachLoading || Boolean(gameOver)}
          onClick={onAskHint}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap sm:ml-auto col-span-2 sm:col-span-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          <Lightbulb className="h-4 w-4" />
          {isCoachLoading ? 'Thinking…' : 'Ask Coach for Hint'}
        </button>
      </div>
    </section>
  );
}
