import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  Lightbulb,
  RefreshCw,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import type { ChatMessage, CoachInsight, MoveRecord } from '../types/chess';
import { CLASSIFICATION_META, groupMovesIntoPairs } from '../utils/chessHelpers';
import { formatScore } from '../engine/evaluator';
import { ECO_OPENINGS, EcoOpening } from '../data/ecoOpenings';

interface CoachPanelProps {
  activeMoveRecord: MoveRecord | null;
  moves: MoveRecord[];
  viewPly: number;
  coachInsight: CoachInsight | null;
  isCoachLoading: boolean;
  coachError: string | null;
  suggestedLine: {
    label: string;
    san: string[];
    uci: string[];
    startPly: number;
    baseEval: number | null;
  };
  previewActive: boolean;
  chatMessages: ChatMessage[];
  isChatLoading: boolean;
  chatError: string | null;
  onTogglePreview: () => void;
  onJumpToPly: (ply: number) => void;
  onHighlightKeySquare: (sq: string) => void;
  onRetryCoach: () => void;
  onAskHint: () => void;
  onSendQuestion: (question: string) => void;
  onCloseDrawer?: () => void;
  onUndoBlunder?: () => void;
  onPlayOpening?: (moves: string[]) => void;
  onSelectOpening?: (moves: string[]) => void;
  onPlayLine?: (moves: string[]) => void;
}

const STARTER_PROMPTS = [
  'What is my main plan here?',
  'Any threats I should watch?',
  'Which piece needs improving?',
];

function formatLineWithNumbers(sanMoves: string[], startPly: number): string {
  if (!sanMoves.length) return '';
  const parts: string[] = [];
  sanMoves.forEach((san, idx) => {
    const ply = startPly + idx + 1;
    const moveNum = Math.ceil(ply / 2);
    const isWhite = ply % 2 === 1;
    if (isWhite) {
      parts.push(`${moveNum}. ${san}`);
    } else if (idx === 0) {
      parts.push(`${moveNum}... ${san}`);
    } else {
      parts.push(san);
    }
  });
  return parts.join(' ');
}

export function CoachPanel({
  activeMoveRecord,
  moves,
  viewPly,
  coachInsight,
  isCoachLoading,
  coachError,
  suggestedLine,
  previewActive,
  chatMessages,
  isChatLoading,
  chatError,
  onTogglePreview,
  onJumpToPly,
  onHighlightKeySquare,
  onRetryCoach,
  onAskHint,
  onSendQuestion,
  onCloseDrawer,
  onUndoBlunder,
  onPlayOpening,
  onSelectOpening,
  onPlayLine,
}: CoachPanelProps) {
  const [question, setQuestion] = useState('');
  const [activePrompt, setActivePrompt] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const moveListEndRef = useRef<HTMLDivElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const trimmedSearchQuery = searchQuery.trim();
  const filteredOpenings = trimmedSearchQuery.length >= 1
    ? ECO_OPENINGS.filter((op) => {
        const q = trimmedSearchQuery.toLowerCase();
        return (
          op.eco.toLowerCase().includes(q) ||
          op.name.toLowerCase().includes(q)
        );
      }).sort((a, b) => {
        const q = trimmedSearchQuery.toLowerCase();
        const aEcoPrefix = a.eco.toLowerCase().startsWith(q);
        const bEcoPrefix = b.eco.toLowerCase().startsWith(q);
        const aNamePrefix = a.name.toLowerCase().startsWith(q);
        const bNamePrefix = b.name.toLowerCase().startsWith(q);
        const aPrefix = aEcoPrefix || aNamePrefix;
        const bPrefix = bEcoPrefix || bNamePrefix;
        if (aPrefix && !bPrefix) return -1;
        if (!aPrefix && bPrefix) return 1;
        return 0;
      })
    : [];

  const handleSelectOpening = (op: EcoOpening) => {
    setSearchQuery('');
    onPlayOpening?.(op.moves);
    onSelectOpening?.(op.moves);
    onPlayLine?.(op.moves);
  };

  const pairs = groupMovesIntoPairs(moves);
  const classification = activeMoveRecord?.classification ?? null;
  const classMeta = classification ? CLASSIFICATION_META[classification] : null;
  const evalBeforeStr =
    activeMoveRecord?.evalBeforeCp !== null && activeMoveRecord?.evalBeforeCp !== undefined
      ? formatScore(activeMoveRecord.evalBeforeCp, null)
      : null;

  useEffect(() => {
    if (viewPly === moves.length) {
      moveListEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [moves.length, viewPly]);

  useEffect(() => {
    if (chatMessages.length > 0) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [chatMessages.length, isChatLoading]);

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || isChatLoading) return;
    setActivePrompt(null);
    onSendQuestion(trimmed);
    setQuestion('');
  };

  const formattedLine = formatLineWithNumbers(suggestedLine.san, suggestedLine.startPly);

  // Filter out redundant user messages if they match the active coach answer
  const displayChat = chatMessages.filter((msg, idx, arr) => {
    if (msg.role === 'user' && STARTER_PROMPTS.includes(msg.text)) {
      // If the next message is a coach response to this prompt, we might want to hide the user message
      // for a "clean" look as requested.
      const next = arr[idx + 1];
      if (next && next.role === 'coach') return false;
    }
    return true;
  });

  const isBlunder = classification === 'blunder' || classification === 'mistake';

  return (
    <aside
      aria-label="AI Chess Coach"
      className="flex flex-col bg-slate-900 overflow-hidden h-full lg:rounded-2xl lg:border lg:border-slate-800"
    >
      {/* Top Panel Header: Title + Move Classification Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-base font-bold text-slate-50 whitespace-nowrap">AI Chess Coach</h2>
          {activeMoveRecord && (
            <>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
                {activeMoveRecord.moveNumber}
                {activeMoveRecord.color === 'w' ? '.' : '...'} {activeMoveRecord.san}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {classMeta && (
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${classMeta.className}`}
            >
              <span className="font-mono" aria-hidden="true">{classMeta.symbol}</span>
              <span>{classMeta.label}</span>
            </span>
          )}
          {onCloseDrawer && (
            <button
              onClick={onCloseDrawer}
              className="lg:hidden p-1 text-slate-400 hover:text-white"
              aria-label="Close drawer"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Main Content */}
      <div className="flex-1 overflow-y-auto slate-scroll divide-y divide-slate-800/80">
        {/* 1. Coach Commentary Card */}
        <div className="p-4 space-y-4">
          {isCoachLoading ? (
            <div className="space-y-2.5 py-1" aria-live="polite">
              <div className="h-4 w-3/5 rounded bg-slate-800 animate-pulse" />
              <div className="h-3.5 w-full rounded bg-slate-800/80 animate-pulse" />
              <div className="h-3.5 w-11/12 rounded bg-slate-800/80 animate-pulse" />
              <div className="h-3 w-2/5 rounded bg-slate-800/60 animate-pulse" />
            </div>
          ) : coachError ? (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 space-y-2" role="alert">
              <div className="flex items-start gap-2 text-xs text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
                <p className="leading-relaxed">{coachError}</p>
              </div>
              <button
                type="button"
                onClick={onRetryCoach}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-slate-900 border border-slate-700 px-3 text-xs font-medium text-slate-100 hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Commentary
              </button>
            </div>
          ) : coachInsight ? (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-bold text-slate-50 leading-snug">
                  {coachInsight.headline}
                </h3>
                {evalBeforeStr && activeMoveRecord?.evalDisplay && coachInsight.source !== 'hint' && (
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap shrink-0 mt-0.5">
                    {evalBeforeStr} → {activeMoveRecord.evalDisplay}
                  </span>
                )}
              </div>

              <p className="text-sm leading-relaxed text-slate-300">
                {coachInsight.explanation}
              </p>

              {isBlunder && onUndoBlunder && (
                <button
                  onClick={onUndoBlunder}
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 active:scale-[0.98] transition-transform"
                >
                  <RotateCcw className="h-4 w-4" />
                  Undo Blunder & Retry
                </button>
              )}

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400 pt-0.5">
                <span className="text-slate-300 font-medium">{coachInsight.tacticalTheme}</span>
                {coachInsight.keySquare && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => onHighlightKeySquare(coachInsight.keySquare!)}
                      className="inline-flex items-center gap-1 font-mono text-cyan-300 hover:text-cyan-200 underline decoration-cyan-500/40 underline-offset-2 cursor-pointer"
                    >
                      <Compass className="h-3 w-3" />
                      Key square {coachInsight.keySquare}
                    </button>
                  </>
                )}
              </div>

              {coachInsight.followUpTip && (
                <p className="text-xs leading-relaxed text-amber-200/90 pt-1 border-t border-slate-800/80">
                  <span className="font-semibold text-amber-300">Next tip:</span> {coachInsight.followUpTip}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2 py-1">
              <h3 className="text-sm font-semibold text-slate-100">
                Play your first move to start coaching
              </h3>
              <p className="text-xs leading-relaxed text-slate-400">
                In Coach Mode, I’ll comment on every move you play, classify inaccuracies or tactics,
                and highlight key squares.
              </p>
              <button
                type="button"
                onClick={onAskHint}
                className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-amber-300 hover:text-amber-200 cursor-pointer"
              >
                <Lightbulb className="h-3.5 w-3.5" />
                Ask for an opening hint
              </button>
            </div>
          )}
        </div>

        {/* 2. Suggested Better Line */}
        <div className="px-4 py-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">{suggestedLine.label}</span>
            <button
              type="button"
              disabled={!suggestedLine.uci.length}
              onClick={onTogglePreview}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 ${
                previewActive
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                  : 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
              }`}
            >
              {previewActive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {previewActive ? 'Hide Preview' : 'Preview'}
            </button>
          </div>

          <div className="rounded-full border border-slate-700/80 bg-slate-950/90 px-3.5 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
            <span className="font-mono text-xs text-slate-100 whitespace-nowrap tabular-nums">
              {formattedLine || 'No continuation available'}
            </span>
          </div>
        </div>

        {/* 3. Move History */}
        <div className="px-4 py-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">Move History</span>
            <div className="flex items-center gap-0.5">
              <button
                disabled={viewPly <= 0}
                onClick={() => onJumpToPly(0)}
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:text-white"
              >
                <ChevronFirst className="h-4 w-4" />
              </button>
              <button
                disabled={viewPly <= 0}
                onClick={() => onJumpToPly(viewPly - 1)}
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                disabled={viewPly >= moves.length}
                onClick={() => onJumpToPly(viewPly + 1)}
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:text-white"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                disabled={viewPly >= moves.length}
                onClick={() => onJumpToPly(moves.length)}
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:text-white"
              >
                <ChevronLast className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="max-h-40 overflow-y-auto no-scrollbar rounded-lg bg-slate-950/60 border border-slate-800/80 p-1.5">
            {pairs.length === 0 ? (
              <p className="px-2 py-4 text-center text-xs text-slate-500">No moves yet.</p>
            ) : (
              <div className="space-y-0.5">
                {pairs.map((pair) => (
                  <div key={pair.moveNumber} className="grid grid-cols-[2.25rem_1fr_1fr] items-center gap-1 text-xs font-mono tabular-nums">
                    <span className="pl-1.5 text-slate-500">{pair.moveNumber}.</span>
                    {pair.white && (
                      <button
                        onClick={() => onJumpToPly(pair.white!.ply)}
                        className={`min-h-[30px] rounded-md px-2 text-left flex items-center justify-between ${
                          viewPly === pair.white.ply ? 'bg-amber-500/20 text-amber-200 font-bold' : 'text-slate-200'
                        }`}
                      >
                        <span>{pair.white.san}</span>
                        {pair.white.classification && (
                          <span className={`text-[10px] ${CLASSIFICATION_META[pair.white.classification].dotColor}`}>
                            {CLASSIFICATION_META[pair.white.classification].symbol}
                          </span>
                        )}
                      </button>
                    )}
                    {pair.black && (
                      <button
                        onClick={() => onJumpToPly(pair.black!.ply)}
                        className={`min-h-[30px] rounded-md px-2 text-left flex items-center justify-between ${
                          viewPly === pair.black.ply ? 'bg-amber-500/20 text-amber-200 font-bold' : 'text-slate-200'
                        }`}
                      >
                        <span>{pair.black.san}</span>
                        {pair.black.classification && (
                          <span className={`text-[10px] ${CLASSIFICATION_META[pair.black.classification].dotColor}`}>
                            {CLASSIFICATION_META[pair.black.classification].symbol}
                          </span>
                        )}
                      </button>
                    )}
                  </div>
                ))}
                <div ref={moveListEndRef} />
              </div>
            )}
          </div>
        </div>

        {/* 4. Position Q&A */}
        <div className="px-4 py-3 space-y-3">
          <span className="text-xs font-medium text-slate-400">Ask About This Position</span>

          <div className="flex flex-wrap gap-1.5">
            {STARTER_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                disabled={isChatLoading}
                onClick={() => {
                  setActivePrompt(prompt);
                  onSendQuestion(prompt);
                }}
                className={`min-h-[34px] rounded-lg border px-2.5 text-xs transition-colors ${
                  activePrompt === prompt
                    ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                    : 'border-slate-700 bg-slate-800/50 text-slate-300'
                }`}
              >
                {prompt}
              </button>
            ))}
          </div>

          {(displayChat.length > 0 || isChatLoading) && (
            <div className="space-y-2 max-h-48 overflow-y-auto no-scrollbar pr-1">
              {displayChat.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'ml-6 bg-slate-800 text-slate-100'
                      : 'mr-3 bg-slate-950/90 border border-slate-800 text-slate-200'
                  }`}
                >
                  <p>{msg.text}</p>
                  {msg.role === 'coach' && (msg.keySquare || msg.followUpTip) && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400">
                      {msg.keySquare && (
                        <button
                          onClick={() => onHighlightKeySquare(msg.keySquare!)}
                          className="font-mono text-cyan-300 hover:text-cyan-200 underline decoration-cyan-500/40 underline-offset-2"
                        >
                          Square {msg.keySquare}
                        </button>
                      )}
                      {msg.keySquare && msg.followUpTip && <span aria-hidden="true">·</span>}
                      {msg.followUpTip && <span className="text-amber-200/85">{msg.followUpTip}</span>}
                    </div>
                  )}
                </div>
              ))}
              {isChatLoading && (
                <div className="mr-3 rounded-xl bg-slate-950/90 border border-slate-800 px-3 py-2 text-xs text-slate-400 animate-pulse">
                  Coach is analyzing...
                </div>
              )}
              <div ref={chatEndRef} />
            </div>
          )}
        </div>
      </div>

      {/* Bottom Sticky Chat Input */}
      <form
        onSubmit={handleChatSubmit}
        className="border-t border-slate-800 bg-slate-950 p-3 flex items-center gap-2 shrink-0 pb-6 lg:pb-3"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask a question..."
          className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!question.trim() || isChatLoading}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-slate-950 disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </aside>
  );
}
