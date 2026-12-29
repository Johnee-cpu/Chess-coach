import { AlertTriangle } from 'lucide-react';
import type { OutOfBookAlert } from '../hooks/useOpeningExplorer';
import type { OpeningDatabase } from '../types/chess';

interface OutOfBookModalProps {
  alert: OutOfBookAlert | null;
  db: OpeningDatabase;
  targetLineName?: string;
  onUndoAndReturn: () => void;
  onContinue: () => void;
}

export function OutOfBookModal({
  alert,
  db,
  targetLineName,
  onUndoAndReturn,
  onContinue,
}: OutOfBookModalProps) {
  if (!alert) return null;

  const dbLabel = db === 'masters' ? 'Masters' : 'Lichess';
  const heading =
    alert.reason === 'master'
      ? 'Deviated from Database Game'
      : alert.reason === 'target'
        ? 'Left Selected Opening Line'
        : 'Out of Opening Book';

  const description =
    alert.reason === 'master'
      ? `deviates from the loaded ${dbLabel} database game.`
      : alert.reason === 'target'
        ? `leaves ${targetLineName ? `the ${targetLineName} line` : 'your selected opening line'}.`
        : `leaves the established ${dbLabel} theory book.`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="out-of-book-title"
    >
      <div className="w-full max-w-sm rounded-2xl border border-amber-500/40 bg-slate-900 p-5 shadow-2xl space-y-4">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
            <AlertTriangle className="h-5 w-5 text-amber-400" />
          </div>
          <div className="space-y-1 min-w-0">
            <h3 id="out-of-book-title" className="text-sm font-bold text-slate-50">
              {heading}
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Your move{' '}
              <span className="font-mono font-bold text-amber-300">{alert.playedSan}</span>{' '}
              {description}
            </p>
          </div>
        </div>

        {alert.topMoves.length > 0 && (
          <div className="rounded-xl bg-slate-950/80 border border-slate-800 px-3 py-2 text-xs">
            <span className="text-slate-400">
              {alert.reason === 'book' ? 'Main theory continuations: ' : 'Expected move: '}
            </span>
            <span className="font-mono font-semibold text-emerald-300">
              {alert.topMoves.join(', ')}
            </span>
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onUndoAndReturn}
            className="flex-1 py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
          >
            Undo &amp; Return to Line
          </button>
          <button
            type="button"
            onClick={onContinue}
            className="py-2 px-3 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
          >
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}
