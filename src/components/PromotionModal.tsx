import type { PieceSymbol } from 'chess.js';
import type { PendingPromotion } from '../types/chess';
import { PIECE_UNICODE } from '../utils/chessHelpers';

interface PromotionModalProps {
  pending: PendingPromotion | null;
  onSelect: (piece: PieceSymbol) => void;
  onCancel: () => void;
}

const PROMOTION_OPTIONS: Array<{ symbol: PieceSymbol; label: string }> = [
  { symbol: 'q', label: 'Queen' },
  { symbol: 'r', label: 'Rook' },
  { symbol: 'b', label: 'Bishop' },
  { symbol: 'n', label: 'Knight' },
];

export function PromotionModal({ pending, onSelect, onCancel }: PromotionModalProps) {
  if (!pending) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="promotion-modal-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-xs rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2
          id="promotion-modal-title"
          className="text-base font-semibold text-slate-50 text-center"
        >
          Promote Pawn
        </h2>
        <p className="mt-1 text-xs text-slate-400 text-center">
          Choose the piece for <span className="font-mono text-slate-200">{pending.to}</span>
        </p>

        <div className="mt-4 grid grid-cols-4 gap-2.5">
          {PROMOTION_OPTIONS.map((opt) => (
            <button
              key={opt.symbol}
              type="button"
              onClick={() => onSelect(opt.symbol)}
              className="flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-700 hover:border-amber-400/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              aria-label={`Promote to ${opt.label}`}
            >
              <span className="text-3xl leading-none text-slate-100">
                {PIECE_UNICODE[pending.color][opt.symbol]}
              </span>
              <span className="text-[11px] font-medium text-slate-300">{opt.label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="mt-4 w-full min-h-[40px] rounded-lg border border-slate-700 bg-transparent text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
