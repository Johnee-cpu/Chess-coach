import { AlertTriangle, RotateCcw, ArrowRight, Loader2, Sparkles } from 'lucide-react';
import type { PendingBlunder } from '../types/chess';

interface BlunderModalProps {
  blunder: PendingBlunder | null;
  onUndo: () => void;
  onConfirm: () => void;
}

export function BlunderModal({ blunder, onUndo, onConfirm }: BlunderModalProps) {
  if (!blunder) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="blunder-modal-title"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-rose-500/40 bg-slate-900 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="blunder-modal-title" className="text-base font-semibold text-slate-50">
              Wait — Blunder Detected ({blunder.moveSan})
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Evaluation drops from{' '}
              <span className="font-mono text-slate-200">{blunder.evalBefore}</span> to{' '}
              <span className="font-mono text-rose-300">{blunder.evalAfter}</span>
              {blunder.winProbLoss > 0 ? ` (−${Math.round(blunder.winProbLoss)}% win chance)` : ''}.
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 text-sm">
          {blunder.isLoading ? (
            <div className="flex items-center gap-2 text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
              <span>AI Coach is analyzing the threat…</span>
            </div>
          ) : blunder.error ? (
            <div className="text-xs text-rose-300">
              <p>{blunder.error}</p>
              {blunder.bestMoveSan && (
                <p className="mt-2 text-slate-300">
                  Stockfish preferred{' '}
                  <span className="font-mono font-semibold text-amber-300">
                    {blunder.bestMoveSan}
                  </span>
                  .
                </p>
              )}
            </div>
          ) : blunder.insight ? (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                <span>{blunder.insight.headline}</span>
              </div>
              <p className="text-xs leading-relaxed text-slate-200">
                {blunder.insight.explanation}
              </p>
              {blunder.insight.followUpTip && (
                <p className="text-[11px] text-slate-400">
                  <span className="font-semibold text-slate-300">Tip:</span>{' '}
                  {blunder.insight.followUpTip}
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-300">
              This move gives your opponent a decisive tactical advantage.
            </p>
          )}

          {blunder.bestMoveSan && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-2.5 text-[11px]">
              <span className="text-slate-400">Better move:</span>
              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono font-semibold text-emerald-300">
                {blunder.bestMoveSan}
              </span>
              {blunder.pvSan.length > 0 && (
                <span className="truncate font-mono text-slate-400">
                  {blunder.pvSan.slice(0, 4).join(' ')}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="mt-5 flex items-center gap-2.5">
          <button
            type="button"
            onClick={onUndo}
            className="flex flex-1 min-h-[42px] items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            Undo Move
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex flex-1 min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/70 px-3 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
          >
            Play Anyway
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
