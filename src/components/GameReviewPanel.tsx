import { useMemo } from 'react';
import { Award, ChevronLeft, ChevronRight, Sparkles, TrendingUp } from 'lucide-react';
import type { MoveClassification, MoveRecord } from '../types/chess';
import { CLASSIFICATION_META } from '../utils/chessHelpers';

interface GameReviewPanelProps {
  moves: MoveRecord[];
  viewPly: number;
  onJumpToPly: (ply: number) => void;
  onAskCoachAboutMove?: () => void;
}

const ORDERED: MoveClassification[] = ['brilliant', 'best', 'good', 'inaccuracy', 'mistake', 'blunder'];

function winPct(cp?: number, mate?: number): number {
  if (mate !== undefined && mate !== null) return mate > 0 ? 100 : 0;
  const s = Math.max(-1000, Math.min(1000, cp ?? 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * s)) - 1);
}

function accFromLoss(diff: number): number {
  if (diff <= 0) return 100;
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * diff) - 3.1669));
}

export function GameReviewPanel({ moves, viewPly, onJumpToPly, onAskCoachAboutMove }: GameReviewPanelProps) {
  const stats = useMemo(() => {
    const counts = {
      w: { brilliant: 0, best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
      b: { brilliant: 0, best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
    };
    const wAcc: number[] = [], bAcc: number[] = [], pts: number[] = Array.of(50);
    moves.forEach((m, i) => {
      const c = i % 2 === 0 ? 'w' : 'b';
      const cls: MoveClassification = m.classification ?? 'good';
      counts[c][cls] = (counts[c][cls] ?? 0) + 1;
      const prev = pts[pts.length - 1];
      const curr = winPct(m.evalAfter?.cp, m.evalAfter?.mate);
      pts.push(curr);
      const loss = (c === 'w' ? prev : 100 - prev) - (c === 'w' ? curr : 100 - curr);
      (c === 'w' ? wAcc : bAcc).push(accFromLoss(loss));
    });
    const avg = (a: number[]) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : 100);
    const keyPlies = moves.map((m, i) => ({ ply: i + 1, cls: m.classification })).filter((x) => x.cls === 'blunder' || x.cls === 'mistake' || x.cls === 'brilliant').map((x) => x.ply);
    return { counts, wAcc: avg(wAcc), bAcc: avg(bAcc), pts, keyPlies };
  }, [moves]);

  if (!moves.length) return null;

  const jumpKey = (dir: -1 | 1) => {
    if (!stats.keyPlies.length) return;
    if (dir === 1) onJumpToPly(stats.keyPlies.find((p) => p > viewPly) ?? stats.keyPlies[0]);
    else onJumpToPly([...stats.keyPlies].reverse().find((p) => p < viewPly) ?? stats.keyPlies[stats.keyPlies.length - 1]);
  };

  const w = 320, h = 72;
  const poly = stats.pts.map((v, i) => (stats.pts.length <= 1 ? 0 : (i / (stats.pts.length - 1)) * w).toFixed(1) + ',' + (h - (v / 100) * h).toFixed(1)).join(' ');

  return (
    <div className="rounded-2xl border border-amber-500/30 bg-slate-900/95 p-4 space-y-3.5 shadow-xl">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-50"><Award className="h-4 w-4 text-amber-400" /> Post-Game Review</span>
        <span className="text-[11px] font-mono text-slate-400">{moves.length} plies</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-slate-100 text-slate-950 px-3 py-2 flex justify-between items-center"><span className="text-xs font-semibold">White</span><span className="text-base font-extrabold font-mono">{stats.wAcc.toFixed(1)}%</span></div>
        <div className="rounded-xl bg-slate-800 border border-slate-700 text-slate-100 px-3 py-2 flex justify-between items-center"><span className="text-xs font-semibold">Black</span><span className="text-base font-extrabold font-mono">{stats.bAcc.toFixed(1)}%</span></div>
      </div>
      <div className="space-y-1">
        <div className="flex justify-between text-[11px] text-slate-400"><span className="inline-flex items-center gap-1"><TrendingUp className="h-3 w-3 text-amber-400" /> Advantage Graph</span><span className="font-mono">Move {viewPly}/{moves.length}</span></div>
        <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950">
          <svg viewBox={'0 0 ' + w + ' ' + h} className="w-full h-16 block cursor-pointer" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onJumpToPly(Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * moves.length)); }}>
            <line x1="0" y1={h / 2} x2={w} y2={h / 2} stroke="#334155" strokeDasharray="3 3" strokeWidth="1" />
            <polygon points={'0,' + h + ' ' + poly + ' ' + w + ',' + h} fill="rgba(241,245,249,0.22)" />
            <polyline fill="none" stroke="#f8fafc" strokeWidth="1.8" points={poly} />
            <line x1={(viewPly / moves.length) * w} y1="0" x2={(viewPly / moves.length) * w} y2={h} stroke="#f59e0b" strokeWidth="2" />
          </svg>
        </div>
      </div>
      <div className="rounded-xl border border-slate-800 bg-slate-950/60 divide-y divide-slate-800/80 text-xs">
        {ORDERED.map((cls) => {
          const m = CLASSIFICATION_META[cls];
          return (
            <div key={cls} className="grid grid-cols-3 items-center px-3 py-1.5">
              <span className="font-mono font-bold text-slate-100">{stats.counts.w[cls]}</span>
              <span className="flex items-center justify-center gap-1.5 text-slate-300"><span className={'h-2 w-2 rounded-full ' + m.dotColor} />{m.label}</span>
              <span className="font-mono font-bold text-slate-100 text-right">{stats.counts.b[cls]}</span>
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <button type="button" disabled={!stats.keyPlies.length} onClick={() => jumpKey(-1)} className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold text-slate-100"><ChevronLeft className="h-3.5 w-3.5" /> Prev Key</button>
        <button type="button" disabled={!stats.keyPlies.length} onClick={() => jumpKey(1)} className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-xs font-semibold text-slate-950">Next Key <ChevronRight className="h-3.5 w-3.5" /></button>
        {onAskCoachAboutMove && <button type="button" onClick={onAskCoachAboutMove} className="py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-amber-300"><Sparkles className="h-3.5 w-3.5" /></button>}
      </div>
    </div>
  );
}
