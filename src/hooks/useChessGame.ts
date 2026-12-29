import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import { classifyMove as classifyEngineMove } from '../engine/classifyMove';
import {
  DEFAULT_STOCKFISH_WORKER_URL,
  StockfishService,
  type PositionAnalysis,
} from '../engine/stockfishWorker';
import { requestCoachFeedback, type CoachAnalyzeRequest } from '../coach/coachService';
import {
  createRoom as createSupabaseRoom,
  getAssignedColor,
  getOrCreatePlayerId,
  joinRoom as joinSupabaseRoom,
  resetOnlineRoom,
  resignOnlineRoom,
  submitOnlineMove,
  subscribeToRoom,
  type ChessRoom,
} from '../multiplayer/roomService';
import type {
  ChatMessage,
  CoachInsight,
  EngineLine,
  GameMode,
  GameOverInfo,
  MoveClassification,
  MoveRecord,
  OnlineRoomState,
  PendingBlunder,
  PendingPromotion,
  PlayerColor,
} from '../types/chess';
import { playChessSound } from '../utils/chessHelpers';

const INITIAL_FEN = new Chess().fen();

const INITIAL_ROOM_STATE: OnlineRoomState = {
  status: 'idle',
  roomCode: null,
  assignedColor: null,
  whiteConnected: false,
  blackConnected: false,
  spectatorCount: 0,
  error: null,
  resignedBy: null,
};

function getOrCreateClientId(): string {
  try {
    const existing = localStorage.getItem('knightline_client_id');
    if (existing && existing.length >= 4) return existing;
    const created = `kl_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    localStorage.setItem('knightline_client_id', created);
    return created;
  } catch {
    return `kl_${Math.random().toString(36).slice(2, 10)}`;
  }
}

function getGameOverInfo(game: Chess, resignedBy: PlayerColor | null): GameOverInfo | null {
  if (resignedBy) {
    const winner: PlayerColor = resignedBy === 'w' ? 'b' : 'w';
    return {
      title: `${winner === 'w' ? 'White' : 'Black'} wins`,
      reason: `${resignedBy === 'w' ? 'White' : 'Black'} resigned.`,
      winner,
    };
  }
  if (!game.isGameOver()) return null;
  if (game.isCheckmate()) {
    const winner: PlayerColor = game.turn() === 'w' ? 'b' : 'w';
    return {
      title: `Checkmate — ${winner === 'w' ? 'White' : 'Black'} wins`,
      reason: `${game.turn() === 'w' ? 'White' : 'Black'} king has no escape.`,
      winner,
    };
  }
  if (game.isStalemate()) {
    return { title: 'Draw by stalemate', reason: 'No legal moves remain.', winner: 'draw' };
  }
  if (game.isThreefoldRepetition()) {
    return { title: 'Draw by repetition', reason: 'Position repeated three times.', winner: 'draw' };
  }
  if (game.isInsufficientMaterial()) {
    return { title: 'Draw', reason: 'Insufficient material to checkmate.', winner: 'draw' };
  }
  return { title: 'Draw', reason: 'Game ended by the 50-move rule.', winner: 'draw' };
}

function buildLineSnapshots(baseFen: string, pvUci: string[]): { fen: string; from: string; to: string; san: string }[] {
  const snapshots: { fen: string; from: string; to: string; san: string }[] = [];
  if (!pvUci.length) return snapshots;
  try {
    const sim = new Chess(baseFen);
    for (const uci of pvUci) {
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? uci[4] : undefined;
      const moved = sim.move({ from, to, promotion });
      if (!moved) break;
      snapshots.push({ fen: sim.fen(), from: moved.from, to: moved.to, san: moved.san });
    }
  } catch {
    return snapshots;
  }
  return snapshots;
}

function formatScore(cp: number, mate: number | null): string {
  if (mate !== null) {
    return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  }
  const pawns = cp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

function uciToSan(fen: string, uci: string | null): string | null {
  if (!uci || uci.length < 4) return null;
  try {
    const sim = new Chess(fen);
    const move = sim.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
    return move ? move.san : null;
  } catch {
    return null;
  }
}

function uciPvToSan(fen: string, pvUci: string[]): string[] {
  const result: string[] = [];
  if (!pvUci.length) return result;
  try {
    const sim = new Chess(fen);
    for (const uci of pvUci) {
      if (uci.length < 4) break;
      const move = sim.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      if (!move) break;
      result.push(move.san);
    }
  } catch {
    return result;
  }
  return result;
}

function analysisToEngineLine(analysis: PositionAnalysis): EngineLine {
  const mate = analysis.score.mate ?? null;
  const cp = analysis.score.cp;
  const pvUci = analysis.pv.slice(0, 6);
  const pvSan = uciPvToSan(analysis.fen, pvUci);
  const bestMoveSan = pvSan[0] ?? uciToSan(analysis.fen, analysis.bestMove);
  return {
    score: {
      cp,
      mate,
      display: formatScore(cp, mate),
    },
    bestMoveUci: analysis.bestMove,
    bestMoveSan,
    pvSan,
    pvUci,
    depth: analysis.depth,
  };
}

function eloToSkillLevel(elo: number): number {
  const normalized = (elo - 400) / (2400 - 400);
  return Math.max(0, Math.min(20, Math.round(normalized * 20)));
}

export function useChessGame() {
  const stockfishRef = useRef<StockfishService | null>(null);
  const stockfishReadyRef = useRef<Promise<void> | null>(null);

  const ensureStockfish = useCallback(async (): Promise<StockfishService> => {
    if (!stockfishRef.current) {
      stockfishRef.current = new StockfishService();
    }
    if (!stockfishReadyRef.current) {
      stockfishReadyRef.current = stockfishRef.current.init(DEFAULT_STOCKFISH_WORKER_URL);
    }
    await stockfishReadyRef.current;
    return stockfishRef.current;
  }, []);

  const gameRef = useRef<Chess>(new Chess());
  const wsRef = useRef<WebSocket | null>(null);
  const onlineRoomRef = useRef<ChessRoom | null>(null);
  const unsubscribeRoomRef = useRef<(() => void) | null>(null);
  const reviewedRoomIdRef = useRef<string | null>(null);
  const clientIdRef = useRef<string>(getOrCreatePlayerId());
  const botTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const evalReqIdRef = useRef<number>(0);

  const [mode, setModeState] = useState<GameMode>('coach');
  const [botElo, setBotElo] = useState<number>(1200);
  const [playerColor, setPlayerColor] = useState<PlayerColor>('w');
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  const [liveFen, setLiveFen] = useState<string>(INITIAL_FEN);
  const [pgn, setPgn] = useState<string>('');
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [viewPly, setViewPly] = useState<number>(0);

  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const [pendingBlunder, setPendingBlunder] = useState<PendingBlunder | null>(null);
  const [isBotThinking, setIsBotThinking] = useState<boolean>(false);

  const [currentEval, setCurrentEval] = useState<EngineLine>({
    score: { cp: 20, mate: null, display: '+0.2' },
    bestMoveUci: 'e2e4',
    bestMoveSan: 'e4',
    pvSan: ['e4', 'e5', 'Nf3', 'Nc6'],
    pvUci: ['e2e4', 'e7e5', 'g1f3', 'b8c6'],
    depth: 12,
  });
  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);

  // Preview suggested better line directly on the board
  const [previewActive, setPreviewActive] = useState<boolean>(false);
  const [previewStep, setPreviewStep] = useState<number>(0);

  // Highlighted key square from Coach commentary
  const [highlightedKeySquare, setHighlightedKeySquare] = useState<string | null>(null);

  // AI Coach state
  const [coachInsight, setCoachInsight] = useState<CoachInsight | null>(null);
  const [isCoachLoading, setIsCoachLoading] = useState<boolean>(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const lastCoachPayloadRef = useRef<CoachAnalyzeRequest | null>(null);

  // Chat Q&A thread
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isChatLoading, setIsChatLoading] = useState<boolean>(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Online Room state
  const [roomState, setRoomState] = useState<OnlineRoomState>(INITIAL_ROOM_STATE);
  const [localResignedBy, setLocalResignedBy] = useState<PlayerColor | null>(null);
  const [hintArrow, setHintArrow] = useState<{ startSquare: string; endSquare: string; color: string } | null>(null);
  const reviewedPassKeyRef = useRef<string | null>(null);

  // Keep latest values in refs for async callbacks
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const botEloRef = useRef(botElo);
  botEloRef.current = botElo;
  const playerColorRef = useRef(playerColor);
  playerColorRef.current = playerColor;
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;
  const movesRef = useRef(moves);
  movesRef.current = moves;
  const viewPlyRef = useRef(viewPly);
  viewPlyRef.current = viewPly;
  const currentEvalRef = useRef(currentEval);
  currentEvalRef.current = currentEval;
  const roomStateRef = useRef(roomState);
  roomStateRef.current = roomState;

  const isViewingLatest = viewPly === moves.length;

  // Base position FEN for the currently viewed ply
  const viewedFen = useMemo(() => {
    if (viewPly === 0) return INITIAL_FEN;
    const rec = moves[viewPly - 1];
    return rec ? rec.fenAfter : liveFen;
  }, [viewPly, moves, liveFen]);

  // Viewed move record (if any)
  const activeMoveRecord = useMemo(() => {
    if (viewPly === 0) return null;
    return moves[viewPly - 1] ?? null;
  }, [viewPly, moves]);

  // Determine the best line to show in "Suggested Better Line"
  const suggestedLineData = useMemo(() => {
    // If looking at a mistake/inaccuracy/blunder or any move that stored a better pre-move line, prefer it!
    if (
      activeMoveRecord &&
      activeMoveRecord.bestLineSan &&
      activeMoveRecord.bestLineSan.length > 0 &&
      activeMoveRecord.bestLineUci &&
      activeMoveRecord.bestLineUci.length > 0 &&
      (activeMoveRecord.classification === 'inaccuracy' ||
        activeMoveRecord.classification === 'mistake' ||
        activeMoveRecord.classification === 'blunder')
    ) {
      return {
        label: 'Suggested Better Line',
        baseFen: activeMoveRecord.fenBefore,
        san: activeMoveRecord.bestLineSan.slice(0, 4),
        uci: activeMoveRecord.bestLineUci.slice(0, 4),
        startPly: activeMoveRecord.ply - 1,
        baseEval: activeMoveRecord.evalBeforeCp,
      };
    }

    return {
      label: activeMoveRecord ? 'Top Continuation' : 'Opening Suggestion',
      baseFen: viewedFen,
      san: currentEval.pvSan.slice(0, 4),
      uci: currentEval.pvUci.slice(0, 4),
      startPly: viewPly,
      baseEval: currentEval.score.cp,
    };
  }, [activeMoveRecord, viewedFen, currentEval, viewPly]);

  const previewSnapshots = useMemo(
    () => buildLineSnapshots(suggestedLineData.baseFen, suggestedLineData.uci),
    [suggestedLineData.baseFen, suggestedLineData.uci],
  );

  // Actual FEN rendered on the chessboard (live, historical, or preview line step)
  const displayFen = useMemo(() => {
    if (previewActive && previewSnapshots.length > 0) {
      const idx = Math.max(0, Math.min(previewStep, previewSnapshots.length - 1));
      return previewSnapshots[idx].fen;
    }
    return viewedFen;
  }, [previewActive, previewSnapshots, previewStep, viewedFen]);

  // Compute legal targets for tap-to-move
  const { legalTargets, captureTargets } = useMemo(() => {
    if (!selectedSquare || previewActive || !isViewingLatest) {
      return { legalTargets: new Set<string>(), captureTargets: new Set<string>() };
    }
    try {
      const chess = new Chess(liveFen);
      const legal = chess.moves({ square: selectedSquare as Square, verbose: true });
      const quiet = new Set<string>();
      const captures = new Set<string>();
      for (const m of legal) {
        if (m.captured) captures.add(m.to);
        else quiet.add(m.to);
      }
      return { legalTargets: quiet, captureTargets: captures };
    } catch {
      return { legalTargets: new Set<string>(), captureTargets: new Set<string>() };
    }
  }, [selectedSquare, previewActive, isViewingLatest, liveFen]);

  const turn: PlayerColor = useMemo(() => {
    try {
      return new Chess(liveFen).turn();
    } catch {
      return 'w';
    }
  }, [liveFen]);

  const effectiveResignedBy = mode === 'online' ? roomState.resignedBy : localResignedBy;
  const gameOver = useMemo(
    () => getGameOverInfo(gameRef.current, effectiveResignedBy),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [liveFen, effectiveResignedBy],
  );

  const checkSquare = useMemo(() => {
    try {
      const chess = new Chess(displayFen);
      if (!chess.inCheck()) return null;
      const kingColor = chess.turn();
      const board = chess.board();
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const cell = board[r][c];
          if (cell && cell.type === 'k' && cell.color === kingColor) {
            return cell.square;
          }
        }
      }
    } catch {
      return null;
    }
    return null;
  }, [displayFen]);

  const lastMoveHighlight = useMemo(() => {
    if (previewActive && previewSnapshots.length > 0) {
      const idx = Math.max(0, Math.min(previewStep, previewSnapshots.length - 1));
      return { from: previewSnapshots[idx].from, to: previewSnapshots[idx].to };
    }
    if (activeMoveRecord) {
      return { from: activeMoveRecord.from, to: activeMoveRecord.to };
    }
    return null;
  }, [previewActive, previewSnapshots, previewStep, activeMoveRecord]);

  const previewArrow = useMemo(() => {
    if (previewActive && previewSnapshots.length > 0) {
      const idx = Math.max(0, Math.min(previewStep, previewSnapshots.length - 1));
      const snap = previewSnapshots[idx];
      return { startSquare: snap.from, endSquare: snap.to, color: 'rgba(245, 158, 11, 0.85)' };
    }
    return hintArrow;
  }, [previewActive, previewSnapshots, previewStep, hintArrow]);

  const pulseKeySquare = useCallback((sq: string) => {
    if (!/^[a-h][1-8]$/i.test(sq)) return;
    const normalized = sq.toLowerCase();
    setHighlightedKeySquare(normalized);
    if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => {
      setHighlightedKeySquare(null);
    }, 3200);
  }, []);

  const callCoachAnalyze = useCallback(async (payload: CoachAnalyzeRequest, source: 'move' | 'hint', moveSan?: string) => {
    lastCoachPayloadRef.current = payload;
    setIsCoachLoading(true);
    setCoachError(null);
    try {
      const insight = await requestCoachFeedback(payload);
      setCoachInsight({
        ...insight,
        source,
        moveSan: moveSan ?? insight.moveSan,
      });
      if (insight.keySquare) {
        pulseKeySquare(insight.keySquare);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch coach commentary.';
      setCoachError(msg);
    } finally {
      setIsCoachLoading(false);
    }
  }, [pulseKeySquare]);

  const retryLastCoachRequest = useCallback(() => {
    if (!lastCoachPayloadRef.current) return;
    const isHint = Boolean(lastCoachPayloadRef.current.isHint);
    const moveSan = typeof lastCoachPayloadRef.current.lastMoveSan === 'string' ? lastCoachPayloadRef.current.lastMoveSan : undefined;
    void callCoachAnalyze(lastCoachPayloadRef.current, isHint ? 'hint' : 'move', moveSan);
  }, [callCoachAnalyze]);

  const evaluateAndRecord = useCallback(
    async (
      fenAfter: string,
      newMoveIndex: number | null,
      previousEvalLine: EngineLine | null,
      playedMove?: Move,
      fenBefore?: string,
      autoCoach?: boolean,
      interceptBlunder?: boolean,
    ): Promise<{ interceptedBlunder: boolean }> => {
      const reqId = ++evalReqIdRef.current;
      setIsEvaluating(true);
      try {
        const sf = await ensureStockfish();
        const analysis = await sf.analyzePosition(fenAfter, { depth: 12, movetimeMs: 450 });
        if (reqId !== evalReqIdRef.current) return { interceptedBlunder: false };
        const nextLine = analysisToEngineLine(analysis);
        setCurrentEval(nextLine);

        if (newMoveIndex !== null && playedMove && fenBefore) {
          const isBestMove = previousEvalLine?.bestMoveUci === `${playedMove.from}${playedMove.to}${playedMove.promotion ?? ''}`;
          const isSacrifice = Boolean(playedMove.captured) && playedMove.piece !== 'p';
          const classified = classifyEngineMove({
            evalBefore: {
              cp: previousEvalLine?.score.cp ?? 0,
              mate: previousEvalLine?.score.mate ?? null,
            },
            evalAfter: {
              cp: nextLine.score.cp,
              mate: nextLine.score.mate,
            },
            movedColor: playedMove.color,
            isBestMove,
            isSacrifice,
          });
          const classification = classified.classification.toLowerCase() as MoveClassification;
          const centipawnLoss = previousEvalLine
            ? Math.max(
                0,
                playedMove.color === 'w'
                  ? previousEvalLine.score.cp - nextLine.score.cp
                  : nextLine.score.cp - previousEvalLine.score.cp,
              )
            : 0;

          setMoves((prev) =>
            prev.map((m, idx) =>
              idx === newMoveIndex
                ? {
                    ...m,
                    evalBeforeCp: previousEvalLine?.score.cp ?? null,
                    evalAfterCp: nextLine.score.cp,
                    evalDisplay: nextLine.score.display,
                    classification,
                    bestMoveSan: previousEvalLine?.bestMoveSan ?? undefined,
                    bestLineSan: previousEvalLine?.pvSan ?? undefined,
                    bestLineUci: previousEvalLine?.pvUci ?? undefined,
                    centipawnLoss,
                  }
                : m,
            ),
          );

          const evalBeforeStr = previousEvalLine
            ? formatScore(previousEvalLine.score.cp, previousEvalLine.score.mate)
            : '0.0';
          const pvSan = previousEvalLine?.pvSan ?? nextLine.pvSan;
          const bestMoveSan = previousEvalLine?.bestMoveSan ?? nextLine.bestMoveSan;

          if (interceptBlunder && modeRef.current === 'coach' && classification === 'blunder') {
            setPendingBlunder({
              moveSan: playedMove.san,
              from: playedMove.from,
              to: playedMove.to,
              evalBefore: evalBeforeStr,
              evalAfter: nextLine.score.display,
              winProbLoss: classified.winProbLoss,
              bestMoveSan,
              pvSan,
              insight: null,
              isLoading: true,
              error: null,
            });
            void requestCoachFeedback({
              fen: fenAfter,
              pgn: gameRef.current.pgn(),
              lastMoveSan: playedMove.san,
              lastMoveFrom: playedMove.from,
              lastMoveTo: playedMove.to,
              playedBy: playedMove.color,
              classification,
              evalBefore: evalBeforeStr,
              evalAfter: nextLine.score.display,
              bestMoveSan,
              pv: pvSan,
              isHint: false,
              isBlunderIntercept: true,
            })
              .then((insight) => {
                setPendingBlunder((prev) => (prev ? { ...prev, insight, isLoading: false } : null));
              })
              .catch((err) => {
                const msg = err instanceof Error ? err.message : 'Unable to fetch blunder explanation.';
                setPendingBlunder((prev) => (prev ? { ...prev, error: msg, isLoading: false } : null));
              });
            return { interceptedBlunder: true };
          }

          if (autoCoach && modeRef.current === 'coach') {
            void callCoachAnalyze(
              {
                fen: fenAfter,
                pgn: gameRef.current.pgn(),
                lastMoveSan: playedMove.san,
                lastMoveFrom: playedMove.from,
                lastMoveTo: playedMove.to,
                playedBy: playedMove.color,
                classification,
                evalBefore: evalBeforeStr,
                evalAfter: nextLine.score.display,
                bestMoveSan,
                pv: pvSan,
                isHint: false,
              },
              'move',
              playedMove.san,
            );
          }
        }
        return { interceptedBlunder: false };
      } catch {
        return { interceptedBlunder: false };
      } finally {
        if (reqId === evalReqIdRef.current) {
          setIsEvaluating(false);
        }
      }
    },
    [callCoachAnalyze, ensureStockfish],
  );

  // Schedule bot move when it's the bot's turn in Coach or Bot mode
  const triggerBotMoveIfNeeded = useCallback(() => {
    if (botTimerRef.current) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }

    const activeMode = modeRef.current;
    if (activeMode !== 'coach' && activeMode !== 'bot') {
      setIsBotThinking(false);
      return;
    }

    const game = gameRef.current;
    if (game.isGameOver()) {
      setIsBotThinking(false);
      return;
    }

    const botColor: PlayerColor = playerColorRef.current === 'w' ? 'b' : 'w';
    if (game.turn() !== botColor) {
      setIsBotThinking(false);
      return;
    }

    setIsBotThinking(true);
    const delay = 360 + Math.floor(Math.random() * 240);
    botTimerRef.current = window.setTimeout(async () => {
      try {
        const fenBefore = gameRef.current.fen();
        const prevEval = currentEvalRef.current;
        const sf = await ensureStockfish();
        await sf.setSkillLevel(eloToSkillLevel(botEloRef.current));
        const botAnalysis = await sf.analyzePosition(fenBefore, { depth: 8, movetimeMs: 400 });
        await sf.setFullStrength();
        const uci = botAnalysis.bestMove;
        if (!uci || uci.length < 4) {
          setIsBotThinking(false);
          return;
        }
        // Double-check mode/turn didn't change during async evaluation
        if ((modeRef.current !== 'coach' && modeRef.current !== 'bot') || gameRef.current.fen() !== fenBefore) {
          setIsBotThinking(false);
          return;
        }

        const executed = gameRef.current.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? (uci[4] as PieceSymbol) : undefined,
        });
        if (!executed) {
          setIsBotThinking(false);
          return;
        }

        const fenAfter = gameRef.current.fen();
        const ply = movesRef.current.length + 1;
        const moveNumber = Math.ceil(ply / 2);
        const rec: MoveRecord = {
          ply,
          moveNumber,
          color: executed.color,
          san: executed.san,
          from: executed.from,
          to: executed.to,
          piece: executed.piece,
          captured: executed.captured,
          promotion: executed.promotion,
          fenBefore,
          fenAfter,
          evalBeforeCp: prevEval.score.cp,
          evalAfterCp: null,
          evalDisplay: prevEval.score.display,
          classification: null,
        };

        setLiveFen(fenAfter);
        setPgn(gameRef.current.pgn());
        setMoves((prev) => [...prev, rec]);
        setViewPly(ply);
        setPreviewActive(false);
        setPreviewStep(0);
        setSelectedSquare(null);
        setIsBotThinking(false);

        if (gameRef.current.isGameOver()) playChessSound('end', soundRef.current);
        else if (gameRef.current.inCheck()) playChessSound('check', soundRef.current);
        else if (executed.captured) playChessSound('capture', soundRef.current);
        else playChessSound('move', soundRef.current);

        // Evaluate after bot reply without overwriting the human's coaching card
        void evaluateAndRecord(fenAfter, ply - 1, prevEval, executed, fenBefore, false);
      } catch {
        setIsBotThinking(false);
      }
    }, delay);
  }, [evaluateAndRecord]);

  // Execute a player move (either local or forwarded to Online Room WebSocket)
  const commitMove = useCallback(
    (from: string, to: string, promotion?: PieceSymbol): boolean => {
      if (viewPlyRef.current !== movesRef.current.length || previewActive || gameOver) return false;

      const game = gameRef.current;
      const activeMode = modeRef.current;

      if (activeMode === 'online') {
        const rs = roomStateRef.current;
        if (rs.status !== 'connected' || !rs.roomCode || rs.assignedColor === 'spectator' || !rs.assignedColor) {
          return false;
        }
        if (game.turn() !== rs.assignedColor) return false;
      } else if (activeMode === 'coach' || activeMode === 'bot') {
        if (game.turn() !== playerColorRef.current) return false;
      }

      const fenBefore = game.fen();
      const prevEval = currentEvalRef.current;

      // Test legality first on a clone so we don't mutate server-authoritative state in online mode prematurely
      const tester = new Chess(fenBefore);
      let validated: Move | null = null;
      try {
        validated = tester.move({ from, to, promotion });
      } catch {
        return false;
      }
      if (!validated) return false;

      if (activeMode === 'online') {
        const currentRoom = onlineRoomRef.current;
        if (!currentRoom) return false;
        setSelectedSquare(null);
        setPendingPromotion(null);
        setHintArrow(null);
        void submitOnlineMove(currentRoom, from, to, promotion, clientIdRef.current)
          .then((updatedRoom) => {
            onlineRoomRef.current = updatedRoom;
          })
          .catch((err) => {
            setRoomState((prev) => ({
              ...prev,
              error: err instanceof Error ? err.message : 'Failed to submit move.',
            }));
          });
        return true;
      }

      const executed = game.move({ from, to, promotion });
      if (!executed) return false;

      const fenAfter = game.fen();
      const ply = movesRef.current.length + 1;
      const moveNumber = Math.ceil(ply / 2);

      const rec: MoveRecord = {
        ply,
        moveNumber,
        color: executed.color,
        san: executed.san,
        from: executed.from,
        to: executed.to,
        piece: executed.piece,
        captured: executed.captured,
        promotion: executed.promotion,
        fenBefore,
        fenAfter,
        evalBeforeCp: prevEval.score.cp,
        evalAfterCp: null,
        evalDisplay: prevEval.score.display,
        classification: null,
      };

      movesRef.current = [...movesRef.current, rec];
      viewPlyRef.current = ply;
      setLiveFen(fenAfter);
      setPgn(game.pgn());
      setMoves((prev) => [...prev, rec]);
      setViewPly(ply);
      setSelectedSquare(null);
      setPendingPromotion(null);
      setPreviewActive(false);
      setPreviewStep(0);
      setHintArrow(null);

      if (game.isGameOver()) playChessSound('end', soundRef.current);
      else if (game.inCheck()) playChessSound('check', soundRef.current);
      else if (executed.captured) playChessSound('capture', soundRef.current);
      else playChessSound('move', soundRef.current);

      const shouldAutoCoach = activeMode === 'coach';
      if (shouldAutoCoach) {
        void evaluateAndRecord(fenAfter, ply - 1, prevEval, executed, fenBefore, true, true).then(
          ({ interceptedBlunder }) => {
            if (!interceptedBlunder) {
              triggerBotMoveIfNeeded();
            }
          },
        );
      } else {
        void evaluateAndRecord(fenAfter, ply - 1, prevEval, executed, fenBefore, false, false);
        triggerBotMoveIfNeeded();
      }
      return true;
    },
    [isViewingLatest, previewActive, gameOver, evaluateAndRecord, triggerBotMoveIfNeeded],
  );

  // Check if moving from -> to requires a pawn promotion modal
  const attemptMove = useCallback(
    (from: string, to: string): boolean => {
      if (!isViewingLatest || previewActive || gameOver) return false;
      const game = gameRef.current;

      const activeMode = modeRef.current;
      if (activeMode === 'online') {
        const rs = roomStateRef.current;
        if (rs.assignedColor === 'spectator' || game.turn() !== rs.assignedColor) return false;
      } else if (activeMode === 'coach' || activeMode === 'bot') {
        if (game.turn() !== playerColorRef.current) return false;
      }

      const piece = game.get(from as Square);
      if (!piece || piece.color !== game.turn()) return false;

      const legalMoves = game.moves({ square: from as Square, verbose: true });
      const matching = legalMoves.filter((m) => m.to === to);
      if (matching.length === 0) return false;

      const isPromo = matching.some((m) => Boolean(m.promotion));
      if (isPromo) {
        setPendingPromotion({ from, to, color: piece.color });
        setSelectedSquare(null);
        return false; // Wait for modal choice
      }

      return commitMove(from, to);
    },
    [isViewingLatest, previewActive, gameOver, commitMove],
  );

  const confirmPromotion = useCallback(
    (piece: PieceSymbol) => {
      if (!pendingPromotion) return;
      commitMove(pendingPromotion.from, pendingPromotion.to, piece);
      setPendingPromotion(null);
    },
    [pendingPromotion, commitMove],
  );

  const cancelPromotion = useCallback(() => {
    setPendingPromotion(null);
  }, []);

  const canInteractWithPiece = useCallback(
    (pieceColor: PlayerColor): boolean => {
      if (!isViewingLatest || previewActive || gameOver || isBotThinking) return false;
      if (pieceColor !== turn) return false;
      if (modeRef.current === 'online') {
        return roomStateRef.current.assignedColor === pieceColor && roomStateRef.current.status === 'connected';
      }
      if (modeRef.current === 'coach' || modeRef.current === 'bot') {
        return pieceColor === playerColorRef.current;
      }
      return true;
    },
    [isViewingLatest, previewActive, gameOver, isBotThinking, turn],
  );

  const handleSquareClick = useCallback(
    (square: string) => {
      if (previewActive || !isViewingLatest || gameOver) return;
      const game = gameRef.current;
      const clickedPiece = game.get(square as Square);

      // Clicking a legal destination for already-selected piece
      if (selectedSquare && square !== selectedSquare) {
        const legal = game.moves({ square: selectedSquare as Square, verbose: true });
        if (legal.some((m) => m.to === square)) {
          attemptMove(selectedSquare, square);
          return;
        }
      }

      // Clicking the same square deselects
      if (selectedSquare === square) {
        setSelectedSquare(null);
        return;
      }

      // Selecting own movable piece
      if (clickedPiece && canInteractWithPiece(clickedPiece.color)) {
        setSelectedSquare(square);
      } else {
        setSelectedSquare(null);
      }
    },
    [previewActive, isViewingLatest, gameOver, selectedSquare, attemptMove, canInteractWithPiece],
  );

  const handlePieceDrop = useCallback(
    (sourceSquare: string, targetSquare: string | null): boolean => {
      if (!targetSquare || sourceSquare === targetSquare) return false;
      return attemptMove(sourceSquare, targetSquare);
    },
    [attemptMove],
  );

  const syncFromSupabaseRoom = useCallback(
    (room: ChessRoom, isMoveEvent: boolean) => {
      onlineRoomRef.current = room;
      const assignedColor = getAssignedColor(room, clientIdRef.current);

      setRoomState({
        status: 'connected',
        roomCode: room.room_code,
        assignedColor,
        whiteConnected: Boolean(room.white_player_id),
        blackConnected: Boolean(room.black_player_id),
        spectatorCount: 0,
        error: null,
        resignedBy: room.resigned_by,
      });

      if (assignedColor === 'b') setOrientation('black');
      else if (assignedColor === 'w') setOrientation('white');

      // Rebuild game and move records from authoritative PGN/FEN
      const rebuilt = new Chess();
      try {
        if (room.pgn && room.pgn.trim().length > 0) {
          rebuilt.loadPgn(room.pgn);
        } else if (room.fen) {
          rebuilt.load(room.fen);
        }
      } catch {
        rebuilt.load(room.fen);
      }

      const historyVerbose = rebuilt.history({ verbose: true });
      const replay = new Chess();
      const newRecords: MoveRecord[] = [];
      for (let i = 0; i < historyVerbose.length; i++) {
        const h = historyVerbose[i];
        const fenBefore = replay.fen();
        const moved = replay.move({ from: h.from, to: h.to, promotion: h.promotion });
        if (!moved) break;
        const fenAfter = replay.fen();
        const prevExisting = movesRef.current[i];
        newRecords.push({
          ply: i + 1,
          moveNumber: Math.floor(i / 2) + 1,
          color: moved.color,
          san: moved.san,
          from: moved.from,
          to: moved.to,
          piece: moved.piece,
          captured: moved.captured,
          promotion: moved.promotion,
          fenBefore,
          fenAfter,
          evalBeforeCp: prevExisting?.evalBeforeCp ?? null,
          evalAfterCp: prevExisting?.evalAfterCp ?? null,
          evalDisplay: prevExisting?.evalDisplay ?? '0.0',
          classification: prevExisting?.classification ?? null,
          bestMoveSan: prevExisting?.bestMoveSan,
          bestLineSan: prevExisting?.bestLineSan,
          bestLineUci: prevExisting?.bestLineUci,
        });
      }

      const prevMoveCount = movesRef.current.length;
      gameRef.current = replay;
      setLiveFen(replay.fen());
      setPgn(replay.pgn());
      setMoves(newRecords);
      setViewPly(newRecords.length);
      setSelectedSquare(null);
      setPendingPromotion(null);
      setPreviewActive(false);

      if (isMoveEvent && newRecords.length > prevMoveCount) {
        if (replay.isGameOver()) playChessSound('end', soundRef.current);
        else if (replay.inCheck()) playChessSound('check', soundRef.current);
        else if (newRecords[newRecords.length - 1]?.captured) playChessSound('capture', soundRef.current);
        else playChessSound('move', soundRef.current);
      }

      void evaluateAndRecord(replay.fen(), null, null);

      // Unlock post-game Stockfish + Gemini AI Coach review once finished
      if (room.status === 'finished' && reviewedRoomIdRef.current !== room.id) {
        reviewedRoomIdRef.current = room.id;
        setIsCoachLoading(true);
        setCoachError(null);
        void ensureStockfish()
          .then(async (sf) => {
            const analysis = await sf.analyzePosition(replay.fen(), { depth: 14 });
            const line = analysisToEngineLine(analysis);
            setCurrentEval(line);
            const lastMove = newRecords[newRecords.length - 1];
            const payload: CoachAnalyzeRequest = {
              fen: replay.fen(),
              lastMoveSan: lastMove?.san ?? 'End',
              playedBy: assignedColor === 'b' ? 'b' : 'w',
              evalBefore: line.score.display,
              evalAfter: line.score.display,
              classification: lastMove?.classification ?? 'good',
              bestMoveSan: line.bestMoveSan,
              pv: line.pvSan,
              pgn: replay.pgn(),
            };
            lastCoachPayloadRef.current = payload;
            const insight = await requestCoachFeedback(payload);
            setCoachInsight(insight);
          })
          .catch((err) => {
            setCoachError(
              err instanceof Error ? err.message : 'Could not load post-game AI coach review.',
            );
          })
          .finally(() => {
            setIsCoachLoading(false);
          });
      }
    },
    [ensureStockfish, evaluateAndRecord],
  );

  const attachRoomSubscription = useCallback(
    (room: ChessRoom) => {
      if (unsubscribeRoomRef.current) {
        unsubscribeRoomRef.current();
        unsubscribeRoomRef.current = null;
      }
      unsubscribeRoomRef.current = subscribeToRoom(room.id, (updatedRoom) => {
        syncFromSupabaseRoom(updatedRoom, true);
      });
    },
    [syncFromSupabaseRoom],
  );

  const createRoom = useCallback(
    async (_color: PlayerColor = 'w') => {
      reviewedRoomIdRef.current = null;
      setRoomState((prev) => ({ ...prev, status: 'connecting', error: null }));
      try {
        const { room } = await createSupabaseRoom(clientIdRef.current);
        syncFromSupabaseRoom(room, false);
        attachRoomSubscription(room);
      } catch (err) {
        setRoomState((prev) => ({
          ...prev,
          status: 'error',
          error: err instanceof Error ? err.message : 'Could not create online room.',
        }));
      }
    },
    [attachRoomSubscription, syncFromSupabaseRoom],
  );

  const joinRoom = useCallback(
    async (code: string) => {
      const cleaned = code.trim().toUpperCase();
      if (cleaned.length < 4) {
        setRoomState((prev) => ({ ...prev, error: 'Enter a valid 6-character room code.' }));
        return;
      }
      reviewedRoomIdRef.current = null;
      setRoomState((prev) => ({ ...prev, status: 'connecting', error: null }));
      try {
        const { room } = await joinSupabaseRoom(cleaned, clientIdRef.current);
        syncFromSupabaseRoom(room, false);
        attachRoomSubscription(room);
      } catch (err) {
        setRoomState((prev) => ({
          ...prev,
          status: 'error',
          error: err instanceof Error ? err.message : 'Could not join online room.',
        }));
      }
    },
    [attachRoomSubscription, syncFromSupabaseRoom],
  );

  const leaveRoom = useCallback(() => {
    if (unsubscribeRoomRef.current) {
      unsubscribeRoomRef.current();
      unsubscribeRoomRef.current = null;
    }
    onlineRoomRef.current = null;
    reviewedRoomIdRef.current = null;
    setRoomState(INITIAL_ROOM_STATE);
  }, []);

  const resignRoom = useCallback(() => {
    const currentRoom = onlineRoomRef.current;
    const color = roomStateRef.current.assignedColor;
    if (!currentRoom || (color !== 'w' && color !== 'b')) return;
    void resignOnlineRoom(currentRoom, color)
      .then((updated) => syncFromSupabaseRoom(updated, true))
      .catch((err) => {
        setRoomState((prev) => ({
          ...prev,
          error: err instanceof Error ? err.message : 'Failed to resign.',
        }));
      });
  }, [syncFromSupabaseRoom]);

  const resignGame = useCallback(() => {
    if (modeRef.current === 'online') {
      resignRoom();
      return;
    }
    if (gameOver || movesRef.current.length === 0) return;
    if (botTimerRef.current) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    setIsBotThinking(false);
    setHintArrow(null);
    const resigner: PlayerColor =
      modeRef.current === 'pass' ? gameRef.current.turn() : playerColorRef.current;
    setLocalResignedBy(resigner);
    playChessSound('end', soundRef.current);
  }, [gameOver, resignRoom]);

  // Automatically unlock Stockfish + AI Coach summary when a Pass & Play match finishes
  useEffect(() => {
    if (mode !== 'pass' || !gameOver || moves.length === 0) return;
    const key = `${moves.length}:${gameOver.title}:${gameOver.reason}`;
    if (reviewedPassKeyRef.current === key) return;
    reviewedPassKeyRef.current = key;

    const finalFen = gameRef.current.fen();
    const finalPgn = gameRef.current.pgn();
    const lastMove = moves[moves.length - 1];
    setIsCoachLoading(true);
    setCoachError(null);
    void ensureStockfish()
      .then(async (sf) => {
        const analysis = await sf.analyzePosition(finalFen, { depth: 12, movetimeMs: 450 });
        const line = analysisToEngineLine(analysis);
        setCurrentEval(line);
        const payload: CoachAnalyzeRequest = {
          fen: finalFen,
          pgn: finalPgn,
          lastMoveSan: lastMove?.san ?? 'End',
          playedBy: lastMove?.color ?? 'w',
          evalBefore: lastMove?.evalDisplay ?? line.score.display,
          evalAfter: line.score.display,
          classification: lastMove?.classification ?? 'good',
          bestMoveSan: line.bestMoveSan,
          pv: line.pvSan,
          userQuestion: `Game finished (${gameOver.title} — ${gameOver.reason}). Summarize the key moments and turning point concisely.`,
        };
        lastCoachPayloadRef.current = payload;
        const insight = await requestCoachFeedback(payload);
        setCoachInsight(insight);
      })
      .catch((err) => {
        setCoachError(
          err instanceof Error ? err.message : 'Could not load post-game AI coach review.',
        );
      })
      .finally(() => {
        setIsCoachLoading(false);
      });
  }, [mode, gameOver, moves, ensureStockfish]);

  const newGame = useCallback(
    (swapColor?: PlayerColor) => {
      reviewedPassKeyRef.current = null;
      setLocalResignedBy(null);
      setHintArrow(null);
      if (modeRef.current === 'online' && onlineRoomRef.current) {
        reviewedRoomIdRef.current = null;
        void resetOnlineRoom(onlineRoomRef.current)
          .then((updated) => syncFromSupabaseRoom(updated, false))
          .catch((err) => {
            setRoomState((prev) => ({
              ...prev,
              error: err instanceof Error ? err.message : 'Failed to reset room.',
            }));
          });
        setCoachInsight(null);
        setCoachError(null);
        setChatMessages([]);
        setPreviewActive(false);
        return;
      }

      if (botTimerRef.current) {
        window.clearTimeout(botTimerRef.current);
        botTimerRef.current = null;
      }

      const nextColor = swapColor ?? playerColorRef.current;
      if (swapColor) {
        setPlayerColor(swapColor);
        setOrientation(swapColor === 'w' ? 'white' : 'black');
      }

      gameRef.current = new Chess();
      movesRef.current = [];
      viewPlyRef.current = 0;
      setLiveFen(INITIAL_FEN);
      setPgn('');
      setMoves([]);
      setViewPly(0);
      setSelectedSquare(null);
      setPendingPromotion(null);
      setIsBotThinking(false);
      setPreviewActive(false);
      setPreviewStep(0);
      setHighlightedKeySquare(null);
      setCoachInsight(null);
      setCoachError(null);
      setChatMessages([]);
      setChatError(null);
      setCurrentEval({
        score: { cp: 20, mate: null, display: '+0.2' },
        bestMoveUci: 'e2e4',
        bestMoveSan: 'e4',
        pvSan: ['e4', 'e5', 'Nf3', 'Nc6'],
        pvUci: ['e2e4', 'e7e5', 'g1f3', 'b8c6'],
        depth: 2,
      });

      if ((modeRef.current === 'coach' || modeRef.current === 'bot') && nextColor === 'b') {
        playerColorRef.current = 'b';
        window.setTimeout(() => triggerBotMoveIfNeeded(), 120);
      }
    },
    [triggerBotMoveIfNeeded, syncFromSupabaseRoom],
  );

  const setMode = useCallback(
    (nextMode: GameMode) => {
      if (nextMode === modeRef.current) return;
      if (modeRef.current === 'online' && nextMode !== 'online') {
        leaveRoom();
      }
      setModeState(nextMode);
      modeRef.current = nextMode;
      setPreviewActive(false);
      setSelectedSquare(null);
      setLocalResignedBy(null);
      setHintArrow(null);
      if (nextMode !== 'online') {
        newGame();
      } else {
        setGameStateForOnlineEntry();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [leaveRoom, newGame],
  );

  const setGameStateForOnlineEntry = useCallback(() => {
    if (botTimerRef.current) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    setIsBotThinking(false);
    setLocalResignedBy(null);
    setHintArrow(null);
    gameRef.current = new Chess();
    movesRef.current = [];
    viewPlyRef.current = 0;
    setLiveFen(INITIAL_FEN);
    setPgn('');
    setMoves([]);
    setViewPly(0);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setPreviewActive(false);
    setCoachInsight(null);
    setCoachError(null);
  }, []);

  const undoMove = useCallback(() => {
    if (modeRef.current === 'online') return;
    if (movesRef.current.length === 0) return;

    if (botTimerRef.current) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    setIsBotThinking(false);
    setLocalResignedBy(null);
    setHintArrow(null);

    const game = gameRef.current;
    // In Coach / Bot mode, undo the bot reply + player move when possible
    const undoCount =
      (modeRef.current === 'coach' || modeRef.current === 'bot') &&
      game.turn() === playerColorRef.current &&
      movesRef.current.length >= 2
        ? 2
        : 1;

    for (let i = 0; i < undoCount; i++) {
      game.undo();
    }

    const updatedMoves = movesRef.current.slice(0, Math.max(0, movesRef.current.length - undoCount));
    const fen = game.fen();
    movesRef.current = updatedMoves;
    viewPlyRef.current = updatedMoves.length;
    setLiveFen(fen);
    setPgn(game.pgn());
    setMoves(updatedMoves);
    setViewPly(updatedMoves.length);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setPreviewActive(false);
    setPreviewStep(0);

    void evaluateAndRecord(fen, null, null);
  }, [evaluateAndRecord]);

  const undoBlunderMove = useCallback(() => {
    setPendingBlunder(null);
    if (movesRef.current.length === 0) return;

    if (botTimerRef.current) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    setIsBotThinking(false);

    const game = gameRef.current;
    // If it's currently the player's turn, it means the bot already replied to the blunder.
    // We need to undo twice (bot move + player blunder).
    // If it's the bot's turn (or player turn but no bot reply yet), undo once.
    const botColor: PlayerColor = playerColorRef.current === 'w' ? 'b' : 'w';
    const undoCount =
      (modeRef.current === 'coach' || modeRef.current === 'bot') &&
      game.turn() === playerColorRef.current &&
      movesRef.current.length >= 2
        ? 2
        : 1;

    for (let i = 0; i < undoCount; i++) {
      game.undo();
    }

    const updatedMoves = movesRef.current.slice(0, Math.max(0, movesRef.current.length - undoCount));
    const fen = game.fen();
    movesRef.current = updatedMoves;
    viewPlyRef.current = updatedMoves.length;
    setLiveFen(fen);
    setPgn(game.pgn());
    setMoves(updatedMoves);
    setViewPly(updatedMoves.length);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setPreviewActive(false);
    setPreviewStep(0);
    setCoachInsight(null);
    setHighlightedKeySquare(null);
    setHintArrow(null);

    void evaluateAndRecord(fen, null, null);
  }, [evaluateAndRecord]);

  const confirmBlunderMove = useCallback(() => {
    const blunder = pendingBlunder;
    setPendingBlunder(null);
    if (blunder?.insight) {
      setCoachInsight(blunder.insight);
      if (blunder.insight.keySquare) {
        pulseKeySquare(blunder.insight.keySquare);
      }
    }
    triggerBotMoveIfNeeded();
  }, [pendingBlunder, pulseKeySquare, triggerBotMoveIfNeeded]);

  const flipBoard = useCallback(() => {
    setOrientation((prev) => (prev === 'white' ? 'black' : 'white'));
  }, []);

  const jumpToPly = useCallback((ply: number) => {
    const clamped = Math.max(0, Math.min(ply, movesRef.current.length));
    viewPlyRef.current = clamped;
    setViewPly(clamped);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setPreviewActive(false);
    setPreviewStep(0);
    setHintArrow(null);
  }, []);

  const togglePreview = useCallback(() => {
    if (previewSnapshots.length === 0) return;
    setPreviewActive((prev) => {
      if (!prev) setPreviewStep(0);
      return !prev;
    });
  }, [previewSnapshots.length]);

  const stepPreview = useCallback(
    (delta: number) => {
      if (previewSnapshots.length === 0) return;
      setPreviewStep((prev) => Math.max(0, Math.min(previewSnapshots.length - 1, prev + delta)));
    },
    [previewSnapshots.length],
  );

  const requestHint = useCallback(async () => {
    const targetFen = viewedFen;
    const sf = await ensureStockfish();
    const analysis = await sf.analyzePosition(targetFen, { depth: 12, movetimeMs: 450 });
    const evalLine = analysisToEngineLine(analysis);
    setCurrentEval(evalLine);

    if (evalLine.bestMoveUci && evalLine.bestMoveUci.length >= 4) {
      const startSquare = evalLine.bestMoveUci.slice(0, 2);
      const endSquare = evalLine.bestMoveUci.slice(2, 4);
      setHintArrow({ startSquare, endSquare, color: 'rgba(245, 158, 11, 0.9)' });
      pulseKeySquare(endSquare);
    }

    await callCoachAnalyze(
      {
        fen: targetFen,
        pgn,
        evalAfter: evalLine.score.display,
        bestMoveSan: evalLine.bestMoveSan,
        pv: evalLine.pvSan,
        isHint: true,
      },
      'hint',
      evalLine.bestMoveSan ?? undefined,
    );
  }, [viewedFen, pgn, callCoachAnalyze, pulseKeySquare, ensureStockfish]);

  const sendCoachQuestion = useCallback(
    async (rawQuestion: string) => {
      const question = rawQuestion.trim();
      if (!question) return;

      const userMsg: ChatMessage = {
        id: `u_${Date.now()}`,
        role: 'user',
        text: question,
        timestamp: Date.now(),
      };
      setChatMessages((prev) => [...prev, userMsg]);
      setIsChatLoading(true);
      setChatError(null);

      try {
        const data = await requestCoachFeedback({
          userQuestion: question,
          fen: viewedFen,
          pgn,
          evalAfter: currentEvalRef.current.score.display,
          lastMoveSan: activeMoveRecord?.san ?? undefined,
          bestMoveSan: suggestedLineData.san[0] ?? currentEvalRef.current.bestMoveSan ?? null,
          bestLineSan: suggestedLineData.san,
          history: chatMessages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        });

        const coachMsg: ChatMessage = {
          id: `c_${Date.now()}`,
          role: 'coach',
          text: data.explanation,
          keySquare: data.keySquare || undefined,
          followUpTip: data.followUpTip || undefined,
          timestamp: Date.now(),
        };
        setChatMessages((prev) => [...prev, coachMsg]);
        if (data.keySquare) {
          pulseKeySquare(data.keySquare);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to send question.';
        setChatError(msg);
      } finally {
        setIsChatLoading(false);
      }
    },
    [viewedFen, pgn, activeMoveRecord, suggestedLineData.san, chatMessages, pulseKeySquare],
  );

  // Auto-join room if ?room=CODE is present in URL on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam && /^[A-Za-z0-9]{4,8}$/.test(roomParam)) {
      setModeState('online');
      modeRef.current = 'online';
      void joinRoom(roomParam.toUpperCase());
    }
    return () => {
      if (botTimerRef.current) window.clearTimeout(botTimerRef.current);
      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
      if (wsRef.current) wsRef.current.close();
      stockfishRef.current?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const playUciMove = useCallback(
    (uci: string): boolean => {
      if (!uci || uci.length < 4) return false;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? (uci[4] as PieceSymbol) : undefined;
      return commitMove(from, to, promotion);
    },
    [commitMove],
  );

  const loadPgnPosition = useCallback((rawPgn: string) => {
    if (!rawPgn.trim()) return;
    if (botTimerRef.current) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    const rebuilt = new Chess();
    try {
      rebuilt.loadPgn(rawPgn);
    } catch {
      return;
    }
    const historyVerbose = rebuilt.history({ verbose: true });
    const replay = new Chess();
    const records: MoveRecord[] = [];
    for (let i = 0; i < historyVerbose.length; i++) {
      const h = historyVerbose[i];
      const fenBefore = replay.fen();
      const moved = replay.move({ from: h.from, to: h.to, promotion: h.promotion });
      if (!moved) break;
      records.push({
        ply: i + 1,
        moveNumber: Math.floor(i / 2) + 1,
        color: moved.color,
        san: moved.san,
        from: moved.from,
        to: moved.to,
        piece: moved.piece,
        captured: moved.captured,
        promotion: moved.promotion,
        fenBefore,
        fenAfter: replay.fen(),
        evalBeforeCp: null,
        evalAfterCp: null,
        evalDisplay: '0.0',
        classification: null,
      });
    }
    gameRef.current = replay;
    movesRef.current = records;
    viewPlyRef.current = 0;
    setLocalResignedBy(null);
    setHintArrow(null);
    setLiveFen(replay.fen());
    setPgn(replay.pgn());
    setMoves(records);
    setViewPly(0);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setPreviewActive(false);
    setPreviewStep(0);
  }, []);

  const playVsBotFromCurrentPosition = useCallback(
    (targetMode: 'bot' | 'coach') => {
      if (botTimerRef.current) {
        window.clearTimeout(botTimerRef.current);
        botTimerRef.current = null;
      }
      const targetMoves = movesRef.current.slice(0, viewPly);
      const replay = new Chess();
      const trimmedRecords: MoveRecord[] = [];
      for (const m of targetMoves) {
        const fenBefore = replay.fen();
        const moved = replay.move({ from: m.from, to: m.to, promotion: m.promotion });
        if (!moved) break;
        trimmedRecords.push({
          ...m,
          fenBefore,
          fenAfter: replay.fen(),
        });
      }
      gameRef.current = replay;
      movesRef.current = trimmedRecords;
      viewPlyRef.current = trimmedRecords.length;
      const sideToMove = replay.turn();
      setLocalResignedBy(null);
      setHintArrow(null);
      setPlayerColor(sideToMove);
      playerColorRef.current = sideToMove;
      setOrientation(sideToMove === 'b' ? 'black' : 'white');
      setLiveFen(replay.fen());
      setPgn(replay.pgn());
      setMoves(trimmedRecords);
      setViewPly(trimmedRecords.length);
      setSelectedSquare(null);
      setPendingPromotion(null);
      setPreviewActive(false);
      setModeState(targetMode);
      modeRef.current = targetMode;
      void evaluateAndRecord(replay.fen(), null, null);
    },
    [evaluateAndRecord, viewPly],
  );

  return {
    // Mode & settings
    mode,
    setMode,
    botElo,
    setBotElo,
    playerColor,
    orientation,
    setOrientation,
    flipBoard,
    soundEnabled,
    setSoundEnabled,

    // Board & game state
    liveFen,
    displayFen,
    viewedFen,
    pgn,
    turn,
    moves,
    viewPly,
    isViewingLatest,
    activeMoveRecord,
    gameOver,
    isBotThinking,
    checkSquare,
    lastMoveHighlight,
    highlightedKeySquare,
    pulseKeySquare,

    // Selection & interaction
    selectedSquare,
    legalTargets,
    captureTargets,
    pendingPromotion,
    confirmPromotion,
    cancelPromotion,
    pendingBlunder,
    undoBlunderMove,
    confirmBlunderMove,
    handleSquareClick,
    handlePieceDrop,
    canInteractWithPiece,

    // Evaluation & preview line
    currentEval,
    isEvaluating,
    suggestedLineData,
    previewActive,
    previewStep,
    previewSnapshots,
    previewArrow,
    togglePreview,
    stepPreview,

    // Actions
    newGame,
    undoMove,
    jumpToPly,
    playUciMove,
    loadPgnPosition,
    playVsBotFromCurrentPosition,

    // AI Coach
    coachInsight,
    isCoachLoading,
    coachError,
    requestHint,
    retryLastCoachRequest,
    chatMessages,
    isChatLoading,
    chatError,
    sendCoachQuestion,

    // Online Room
    roomState,
    createRoom,
    joinRoom,
    leaveRoom,
    resignRoom,
    resignGame,
  };
}
