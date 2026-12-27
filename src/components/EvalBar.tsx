import { scoreToWhitePercent } from '../engine/evaluator';
import type { EngineScore } from '../types/chess';

interface EvalBarProps {
  score: EngineScore;
  orientation: 'white' | 'black';
  layout: 'horizontal' | 'vertical';
  isEvaluating?: boolean;
}

export function EvalBar({ score, orientation, layout, isEvaluating }: EvalBarProps) {
  const whitePct = scoreToWhitePercent(score);
  const whiteLeads = score.mate !== null ? score.mate > 0 : score.cp >= 0;

  if (layout === 'horizontal') {
    return (
      <div
        className="flex items-center gap-2.5 w-full"
        aria-label={`Position evaluation ${score.display}`}
      >
        <div className="relative h-3 flex-1 overflow-hidden rounded-full bg-slate-800 border border-slate-700/70">
          <div
            className="h-full bg-slate-100 transition-transform duration-300 ease-out origin-left"
            style={{
              width: '100%',
              transform: `scaleX(${whitePct / 100})`,
            }}
          />
          <div className="absolute inset-y-0 left-1/2 w-px bg-slate-500/70" aria-hidden="true" />
        </div>
        <span
          className={`font-mono text-xs font-semibold tabular-nums min-w-[44px] text-right ${
            whiteLeads ? 'text-slate-100' : 'text-amber-300'
          } ${isEvaluating ? 'opacity-70' : ''}`}
        >
          {score.display}
        </span>
      </div>
    );
  }

  // Vertical layout for desktop alongside board
  const whiteAtBottom = orientation === 'white';

  return (
    <div
      className="flex flex-col items-center gap-1.5 select-none self-stretch"
      aria-label={`Position evaluation ${score.display}`}
    >
      <div className="relative w-7 flex-1 min-h-[240px] overflow-hidden rounded-lg bg-slate-900 border border-slate-700/80 flex flex-col">
        {whiteAtBottom ? (
          <>
            <div className="w-full bg-slate-900 flex-1 relative">
              {!whiteLeads && (
                <span className="absolute top-1.5 inset-x-0 text-center font-mono text-[10px] font-semibold text-slate-100 tabular-nums leading-none">
                  {score.display}
                </span>
              )}
            </div>
            <div
              className="w-full bg-slate-100 relative transition-[flex-basis] duration-300 ease-out"
              style={{ flexBasis: `${whitePct}%` }}
            >
              {whiteLeads && (
                <span className="absolute bottom-1.5 inset-x-0 text-center font-mono text-[10px] font-semibold text-slate-900 tabular-nums leading-none">
                  {score.display}
                </span>
              )}
            </div>
          </>
        ) : (
          <>
            <div
              className="w-full bg-slate-100 relative transition-[flex-basis] duration-300 ease-out"
              style={{ flexBasis: `${whitePct}%` }}
            >
              {whiteLeads && (
                <span className="absolute top-1.5 inset-x-0 text-center font-mono text-[10px] font-semibold text-slate-900 tabular-nums leading-none">
                  {score.display}
                </span>
              )}
            </div>
            <div className="w-full bg-slate-900 flex-1 relative">
              {!whiteLeads && (
                <span className="absolute bottom-1.5 inset-x-0 text-center font-mono text-[10px] font-semibold text-slate-100 tabular-nums leading-none">
                  {score.display}
                </span>
              )}
            </div>
          </>
        )}
      </div>
      <span
        className={`font-mono text-[11px] font-medium tabular-nums ${
          isEvaluating ? 'text-amber-400' : 'text-slate-400'
        }`}
      >
        {score.display}
      </span>
    </div>
  );
}
