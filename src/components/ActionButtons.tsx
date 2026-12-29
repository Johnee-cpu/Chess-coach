import { Flag, FlipVertical2, Lightbulb, RotateCcw, Undo2 } from 'lucide-react';
import type { GameMode, GameOverInfo } from '../types/chess';

interface ActionButtonsProps {
  mode: GameMode;
  gameOver: GameOverInfo | null;
  totalPlies: number;
  canUndo: boolean;
  isLiveOnlineMatch: boolean;
  isCoachLoading: boolean;
  onNewGame: () => void;
  onFlipBoard: () => void;
  onUndo: () => void;
  onResignGame?: () => void;
  onAskHint: () => void;
  className?: string;
}

export function ActionButtons({
  mode,
  gameOver,
  totalPlies,
  canUndo,
  isLiveOnlineMatch,
  isCoachLoading,
  onNewGame,
  onFlipBoard,
  onUndo,
  onResignGame,
  onAskHint,
  className = '',
}: ActionButtonsProps) {
  const showResign =
    (mode === 'coach' || mode === 'bot' || mode === 'pass' || mode === 'online') &&
    !gameOver &&
    totalPlies > 0 &&
    Boolean(onResignGame);

  return (
    <div className={`flex items-center gap-1.5 px-1.5 py-1.5 shrink-0 overflow-x-auto no-scrollbar ${className}`}>
      <button
        type="button"
        onClick={onNewGame}
        className="flex-1 min-w-[60px] flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
      >
        <RotateCcw className="h-4 w-4" />
        <span className="text-[10px] font-medium">New</span>
      </button>
      <button
        type="button"
        onClick={onFlipBoard}
        className="flex-1 min-w-[60px] flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
      >
        <FlipVertical2 className="h-4 w-4" />
        <span className="text-[10px] font-medium">Flip</span>
      </button>
      <button
        type="button"
        disabled={!canUndo}
        onClick={onUndo}
        className="flex-1 min-w-[60px] flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed"
      >
        <Undo2 className="h-4 w-4" />
        <span className="text-[10px] font-medium">Undo</span>
      </button>
      {showResign && (
        <button
          type="button"
          onClick={onResignGame}
          className="flex-1 min-w-[60px] flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl bg-rose-950/80 border border-rose-800/70 text-rose-200 hover:bg-rose-900/80 transition-colors cursor-pointer"
        >
          <Flag className="h-4 w-4" />
          <span className="text-[10px] font-medium">Resign</span>
        </button>
      )}
      {!isLiveOnlineMatch && (
        <button
          type="button"
          disabled={isCoachLoading || Boolean(gameOver)}
          onClick={onAskHint}
          className="flex-1 min-w-[60px] flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          <Lightbulb className="h-4 w-4" />
          <span className="text-[10px]">{isCoachLoading ? '...' : 'Hint'}</span>
        </button>
      )}
    </div>
  );
}
