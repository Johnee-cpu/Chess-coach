import { BookOpen, Volume2, VolumeX } from 'lucide-react';
import type { GameMode } from '../types/chess';
import { getEloLabel } from '../utils/chessHelpers';

interface TopBarProps {
  mode: GameMode;
  onModeChange: (mode: GameMode) => void;
  botElo: number;
  onBotEloChange: (elo: number) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
}

const MODES: Array<{ id: GameMode; label: string; shortLabel: string; hasIcon?: boolean }> = [
  { id: 'coach', label: 'Coach Mode (vs Bot)', shortLabel: 'Coach' },
  { id: 'bot', label: 'Bot Match', shortLabel: 'Bot' },
  { id: 'pass', label: 'Pass & Play', shortLabel: 'Pass' },
  { id: 'online', label: 'Online Room', shortLabel: 'Online' },
  { id: 'openings', label: 'Opening Explorer', shortLabel: 'Opening Explorer', hasIcon: true },
];

export function TopBar({
  mode,
  onModeChange,
  botElo,
  onBotEloChange,
  soundEnabled,
  onToggleSound,
}: TopBarProps) {
  const showEloSlider = mode === 'coach' || mode === 'bot';

  return (
    <header className="w-full border-b border-slate-800/90 bg-slate-950/95 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-3 sm:px-5">
        {/* Main Header Row */}
        <div className="flex h-12 lg:h-14 items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-lg font-semibold text-amber-400"
              aria-hidden="true"
            >
              ♞
            </span>
            <span className="text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap">
              Knightline
            </span>
          </div>

          {/* Desktop Mode Selector */}
          <nav
            aria-label="Game mode"
            className="hidden lg:flex items-center gap-1 rounded-xl bg-slate-900 p-1 border border-slate-800"
          >
            {MODES.map((item) => {
              const active = mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onModeChange(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    active
                      ? 'bg-slate-800 text-amber-300 shadow-sm'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                  }`}
                >
                  {item.hasIcon && <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right Controls: Sound Toggle */}
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute chess sounds' : 'Enable chess sounds'}
            title={soundEnabled ? 'Mute sounds' : 'Enable sounds'}
            className="flex h-9 w-9 lg:h-10 lg:w-10 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-slate-500" />}
          </button>
        </div>

        {/* Mobile / Tablet Mode Selector */}
        <nav
          aria-label="Game mode mobile"
          className="flex lg:hidden items-center gap-1 overflow-x-auto pb-1.5 no-scrollbar"
        >
          {MODES.map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onModeChange(item.id)}
                className={`inline-flex items-center gap-1 min-h-[34px] px-2 py-1 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 border transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  active
                    ? 'bg-slate-800 border-amber-500/40 text-amber-300'
                    : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.hasIcon && <BookOpen className="h-3 w-3 shrink-0" aria-hidden="true" />}
                {item.shortLabel}
              </button>
            );
          })}
        </nav>

        {/* Bot Elo Slider Row */}
        {showEloSlider && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-800/70 py-1.5 lg:py-2.5">
            <div className="flex items-baseline gap-2 shrink-0">
              <label
                htmlFor="bot-elo-slider"
                className="text-xs font-medium text-slate-400"
              >
                Bot Elo
              </label>
              <span className="font-mono text-sm font-semibold text-amber-300 tabular-nums">
                {botElo}
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="text-xs text-slate-400">{getEloLabel(botElo)}</span>
            </div>

            <div className="flex flex-1 items-center gap-2 min-w-[180px] max-w-md">
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">400</span>
              <input
                id="bot-elo-slider"
                type="range"
                min={400}
                max={2400}
                step={50}
                value={botElo}
                onChange={(e) => onBotEloChange(Number(e.target.value))}
                className="elo-slider w-full"
              />
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">2400</span>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
