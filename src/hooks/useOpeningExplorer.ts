import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { Arrow } from 'react-chessboard';
import {
  clearOpeningCacheForFen,
  fetchMasterGamePgn,
  fetchOpeningExplorer,
  pickWeightedMove,
} from '../services/openingExplorer';
import type {
  GameMode,
  MoveRecord,
  OpeningDatabase,
  OpeningExplorerData,
  OpeningGameRef,
  OpeningSubMode,
  OpeningTimeRange,
  PlayerColor,
} from '../types/chess';

const ARROW_COLORS = [
  'rgba(245, 158, 11, 0.78)', // #1 most popular (amber)
  'rgba(56, 189, 248, 0.56)', // #2 (sky)
  'rgba(148, 163, 184, 0.42)', // #3 (slate)
];

const AUTO_MOVE_DELAY_MS = 650;

export interface TargetOpeningLine {
  eco?: string;
  name: string;
  moves: string[];
}

export interface OutOfBookAlert {
  reason: 'target' | 'book' | 'master';
  playedSan: string;
  topMoves: string[];
}

interface UseOpeningExplorerOptions {
  mode: GameMode;
  viewedFen: string;
  turn: PlayerColor;
  moves: MoveRecord[];
  viewPly: number;
  onPlayUciMove: (uci: string) => boolean;
  onUndoSingleMove: () => void;
  onResetBoard: () => void;
  onLoadPgn: (pgn: string) => void;
  onSetOrientation: (orientation: 'white' | 'black') => void;
}

export function useOpeningExplorer({
  mode,
  viewedFen,
  turn,
  moves,
  viewPly,
  onPlayUciMove,
  onUndoSingleMove,
  onResetBoard,
  onLoadPgn,
  onSetOrientation,
}: UseOpeningExplorerOptions) {
  const [db, setDb] = useState<OpeningDatabase>('masters');
  const [timeRange, setTimeRange] = useState<OpeningTimeRange>('all');
  const [subMode, setSubMode] = useState<OpeningSubMode>('explore');
  const [drillColor, setDrillColor] = useState<PlayerColor>('w');
  const [targetLine, setTargetLine] = useState<TargetOpeningLine | null>(null);

  const [data, setData] = useState<OpeningExplorerData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outOfBook, setOutOfBook] = useState<OutOfBookAlert | null>(null);

  const [loadedMasterGame, setLoadedMasterGame] = useState<{
    id: string;
    title: string;
    pgn: string;
  } | null>(null);
  const [masterGameMoves, setMasterGameMoves] = useState<string[]>([]);
  const [isLoadingGame, setIsLoadingGame] = useState(false);
  const [masterGameError, setMasterGameError] = useState<string | null>(null);

  const [refreshNonce, setRefreshNonce] = useState(0);
  const forceRefreshRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const drillTimerRef = useRef<number | null>(null);
  const autoPlayTimersRef = useRef<number[]>([]);
  const isAutoPlayingRef = useRef(false);
  const prevMoveCountRef = useRef(0);
  const prevDataMovesRef = useRef<string[]>([]);
  const onPlayUciMoveRef = useRef(onPlayUciMove);
  onPlayUciMoveRef.current = onPlayUciMove;

  const isActive = mode === 'openings';

  const clearAutoPlayTimers = useCallback(() => {
    for (const id of autoPlayTimersRef.current) {
      window.clearTimeout(id);
    }
    autoPlayTimersRef.current = [];
    isAutoPlayingRef.current = false;
  }, []);

  const clearDrillTimer = useCallback(() => {
    if (drillTimerRef.current !== null) {
      window.clearTimeout(drillTimerRef.current);
      drillTimerRef.current = null;
    }
  }, []);

  // Fetch opening data with 250ms debounce & AbortController
  useEffect(() => {
    if (!isActive) return;

    const timer = window.setTimeout(() => {
      if (abortRef.current) abortRef.current.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const force = forceRefreshRef.current;
      forceRefreshRef.current = false;

      setIsLoading(true);
      setError(null);

      fetchOpeningExplorer(viewedFen, db, timeRange, {
        signal: controller.signal,
        forceRefresh: force,
      })
        .then((res) => {
          setData(res);
          if (res.moves.length > 0) {
            prevDataMovesRef.current = res.moves.slice(0, 4).map((m) => m.san);
          }
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setError(err instanceof Error ? err.message : 'Failed to load opening explorer data.');
        })
        .finally(() => {
          if (abortRef.current === controller) {
            setIsLoading(false);
          }
        });
    }, 250);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isActive, viewedFen, db, timeRange, refreshNonce]);

  // Cleanup on unmount or leaving Opening Explorer
  useEffect(() => {
    if (!isActive) {
      clearAutoPlayTimers();
      clearDrillTimer();
      setOutOfBook(null);
    }
    return () => {
      if (abortRef.current) abortRef.current.abort();
      clearAutoPlayTimers();
      clearDrillTimer();
    };
  }, [isActive, clearAutoPlayTimers, clearDrillTimer]);

  // Out-of-book / target-line / master-game deviation detection & strict opponent auto-play
  useEffect(() => {
    if (!isActive) return;
    if (viewPly !== moves.length) return;

    const lastMove = moves[moves.length - 1];
    const justPlayedNewMove = moves.length > prevMoveCountRef.current;
    prevMoveCountRef.current = moves.length;

    // Never warn while programmatically loading an opening line
    if (isAutoPlayingRef.current) return;

    // 1. Check deviation from a loaded Master/Lichess database game
    if (loadedMasterGame && masterGameMoves.length > 0 && justPlayedNewMove && lastMove) {
      const expectedMasterSan = masterGameMoves[moves.length - 1];
      if (expectedMasterSan && lastMove.san !== expectedMasterSan) {
        setOutOfBook({
          reason: 'master',
          playedSan: lastMove.san,
          topMoves: [expectedMasterSan],
        });
        return;
      }
    }

    // 2. Check deviation from the locked target opening line during training
    if (subMode === 'drill' && targetLine && justPlayedNewMove && lastMove) {
      const expectedSan =
        moves.length <= targetLine.moves.length ? targetLine.moves[moves.length - 1] : null;
      const isUserMove = lastMove.color === drillColor;
      if (isUserMove && expectedSan && lastMove.san !== expectedSan) {
        setOutOfBook({
          reason: 'target',
          playedSan: lastMove.san,
          topMoves: [expectedSan],
        });
        return;
      }
    }

    // 3. Auto-play exact opponent move from targetLine immediately (even offline / without API response)
    if (
      subMode === 'drill' &&
      !loadedMasterGame &&
      targetLine &&
      turn !== drillColor &&
      !outOfBook &&
      moves.length < targetLine.moves.length
    ) {
      clearDrillTimer();
      drillTimerRef.current = window.setTimeout(() => {
        const forcedSan = targetLine.moves[moves.length];
        if (!forcedSan) return;
        const apiMatch = data?.moves.find((m) => m.san === forcedSan);
        let uci = apiMatch?.uci ?? null;
        if (!uci) {
          try {
            const sim = new Chess(viewedFen);
            const mv = sim.move(forcedSan);
            if (mv) uci = mv.from + mv.to + (mv.promotion ?? '');
          } catch {
            uci = null;
          }
        }
        if (uci) onPlayUciMoveRef.current(uci);
      }, AUTO_MOVE_DELAY_MS);
      return;
    }

    // Wait for API data matching current position before general book checking / random fallback
    if (isLoading || !data) return;

    const totalGames = data.white + data.draws + data.black;
    const isPastTarget = Boolean(targetLine && moves.length > targetLine.moves.length);
    const isUserColor = subMode === 'drill' ? lastMove?.color === drillColor : true;

    // 4. General out-of-book check (leaving Masters/Lichess opening book)
    if (
      justPlayedNewMove &&
      lastMove &&
      isUserColor &&
      !loadedMasterGame &&
      totalGames === 0 &&
      data.moves.length === 0 &&
      (!targetLine || isPastTarget)
    ) {
      setOutOfBook({
        reason: 'book',
        playedSan: lastMove.san,
        topMoves: prevDataMovesRef.current,
      });
      return;
    }

    // 5. Only play a weighted book move if NO specific targetLine was chosen
    if (
      subMode === 'drill' &&
      !loadedMasterGame &&
      !targetLine &&
      turn !== drillColor &&
      data.moves.length > 0 &&
      !outOfBook
    ) {
      clearDrillTimer();
      drillTimerRef.current = window.setTimeout(() => {
        const pick = pickWeightedMove(data.moves);
        if (pick) onPlayUciMoveRef.current(pick.uci);
      }, AUTO_MOVE_DELAY_MS);
    }
  }, [
    isActive,
    subMode,
    loadedMasterGame,
    masterGameMoves,
    targetLine,
    viewPly,
    viewedFen,
    moves,
    turn,
    drillColor,
    data,
    isLoading,
    outOfBook,
    clearDrillTimer,
  ]);

  const selectOpeningLine = useCallback(
    (opening: TargetOpeningLine) => {
      clearAutoPlayTimers();
      clearDrillTimer();
      setOutOfBook(null);
      setLoadedMasterGame(null);
      setMasterGameMoves([]);
      setSubMode('explore');
      setTargetLine(opening);
      prevMoveCountRef.current = 0;
      onResetBoard();

      const sim = new Chess();
      const uciQueue: string[] = [];
      for (const san of opening.moves) {
        try {
          const m = sim.move(san);
          if (!m) break;
          uciQueue.push(m.from + m.to + (m.promotion ?? ''));
        } catch {
          break;
        }
      }

      if (uciQueue.length === 0) return;
      isAutoPlayingRef.current = true;

      uciQueue.forEach((uci, idx) => {
        const timerId = window.setTimeout(() => {
          onPlayUciMoveRef.current(uci);
          if (idx === uciQueue.length - 1) {
            // Release autoplay guard slightly after React commits the last move
            const releaseId = window.setTimeout(() => {
              isAutoPlayingRef.current = false;
            }, 80);
            autoPlayTimersRef.current.push(releaseId);
          }
        }, idx * AUTO_MOVE_DELAY_MS);
        autoPlayTimersRef.current.push(timerId);
      });
    },
    [clearAutoPlayTimers, clearDrillTimer, onResetBoard],
  );

  const handleChangeSubMode = useCallback(
    (next: OpeningSubMode) => {
      clearAutoPlayTimers();
      clearDrillTimer();
      setOutOfBook(null);
      setSubMode(next);

      if (next === 'drill') {
        // Lock the selected opening line (do NOT wipe targetLine!)
        setLoadedMasterGame(null);
        setMasterGameMoves([]);
        onSetOrientation(drillColor === 'b' ? 'black' : 'white');
        onResetBoard();
        prevMoveCountRef.current = 0;
      }
    },
    [clearAutoPlayTimers, clearDrillTimer, drillColor, onResetBoard, onSetOrientation],
  );

  const handleChangeDrillColor = useCallback(
    (color: PlayerColor) => {
      setDrillColor(color);
      setOutOfBook(null);
      onSetOrientation(color === 'b' ? 'black' : 'white');
      if (subMode === 'drill') {
        clearAutoPlayTimers();
        clearDrillTimer();
        setLoadedMasterGame(null);
        setMasterGameMoves([]);
        onResetBoard();
        prevMoveCountRef.current = 0;
      }
    },
    [clearAutoPlayTimers, clearDrillTimer, onResetBoard, onSetOrientation, subMode],
  );

  const handleRefresh = useCallback(() => {
    clearOpeningCacheForFen(viewedFen, db, timeRange);
    forceRefreshRef.current = true;
    setRefreshNonce((n) => n + 1);
  }, [viewedFen, db, timeRange]);

  const handleResetLine = useCallback(() => {
    clearAutoPlayTimers();
    clearDrillTimer();
    setOutOfBook(null);
    setLoadedMasterGame(null);
    setMasterGameMoves([]);
    prevMoveCountRef.current = 0;
    onResetBoard();
    if (subMode === 'drill') {
      onSetOrientation(drillColor === 'b' ? 'black' : 'white');
    }
  }, [clearAutoPlayTimers, clearDrillTimer, onResetBoard, onSetOrientation, subMode, drillColor]);

  const handleRetryOutOfBook = useCallback(() => {
    setOutOfBook(null);
    onUndoSingleMove();
  }, [onUndoSingleMove]);

  const handleLoadMasterGame = useCallback(
    async (game: OpeningGameRef) => {
      clearAutoPlayTimers();
      clearDrillTimer();
      setIsLoadingGame(true);
      setMasterGameError(null);
      setOutOfBook(null);
      setSubMode('explore');
      try {
        const pgn = await fetchMasterGamePgn(game.id);
        let parsedSans: string[] = [];
        try {
          const parser = new Chess();
          parser.loadPgn(pgn);
          parsedSans = parser.history();
        } catch {
          parsedSans = [];
        }
        setMasterGameMoves(parsedSans);
        setLoadedMasterGame({
          id: game.id,
          title: `${game.white.name} vs ${game.black.name} (${game.year})`,
          pgn,
        });
        prevMoveCountRef.current = parsedSans.length;
        onLoadPgn(pgn);
      } catch (err) {
        setMasterGameError(
          err instanceof Error ? err.message : 'Unable to load master game PGN.',
        );
      } finally {
        setIsLoadingGame(false);
      }
    },
    [clearAutoPlayTimers, clearDrillTimer, onLoadPgn],
  );

  const handleClearMasterGame = useCallback(() => {
    setLoadedMasterGame(null);
    setMasterGameMoves([]);
    setMasterGameError(null);
  }, []);

  const isTargetLineComplete = Boolean(
    isActive &&
      subMode === 'drill' &&
      targetLine &&
      targetLine.moves.length > 0 &&
      moves.length >= targetLine.moves.length &&
      !outOfBook,
  );

  // Top 3 move arrows for Explore mode
  const topArrows: Arrow[] = useMemo(() => {
    if (!isActive || subMode !== 'explore' || loadedMasterGame || !data?.moves?.length) {
      return [];
    }
    return data.moves.slice(0, 3).map((m, idx) => ({
      startSquare: m.uci.slice(0, 2),
      endSquare: m.uci.slice(2, 4),
      color: ARROW_COLORS[idx] ?? ARROW_COLORS[2],
    }));
  }, [isActive, subMode, loadedMasterGame, data]);

  const isBookMove = useMemo(() => {
    if (!isActive || viewPly === 0 || outOfBook) return false;
    if (loadedMasterGame) return true;
    const viewedMove = moves[viewPly - 1];
    if (targetLine && viewPly <= targetLine.moves.length && viewedMove?.san === targetLine.moves[viewPly - 1]) {
      return true;
    }
    return Boolean(data && (data.white + data.draws + data.black > 0 || data.moves.length > 0));
  }, [isActive, viewPly, outOfBook, loadedMasterGame, moves, targetLine, data]);

  return {
    db,
    setDb,
    timeRange,
    setTimeRange,
    subMode,
    setSubMode: handleChangeSubMode,
    targetLine,
    setTargetLine,
    selectOpeningLine,
    isTargetLineComplete,
    drillColor,
    setDrillColor: handleChangeDrillColor,
    data,
    isLoading,
    error,
    outOfBook,
    loadedMasterGame,
    isLoadingGame,
    masterGameError,
    topArrows,
    refresh: handleRefresh,
    resetLine: handleResetLine,
    retryOutOfBook: handleRetryOutOfBook,
    dismissOutOfBook: () => setOutOfBook(null),
    isBookMove,
    loadMasterGame: handleLoadMasterGame,
    clearMasterGame: handleClearMasterGame,
  };
}
