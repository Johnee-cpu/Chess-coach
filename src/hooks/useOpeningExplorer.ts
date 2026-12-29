import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  const [targetLine, setTargetLine] = useState<{ name: string; moves: string[] } | null>(null);

  const [data, setData] = useState<OpeningExplorerData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outOfBook, setOutOfBook] = useState<{ playedSan: string; topMoves: string[] } | null>(null);

  const [loadedMasterGame, setLoadedMasterGame] = useState<{
    id: string;
    title: string;
    pgn: string;
  } | null>(null);
  const [isLoadingGame, setIsLoadingGame] = useState(false);
  const [masterGameError, setMasterGameError] = useState<string | null>(null);

  const [refreshNonce, setRefreshNonce] = useState(0);
  const forceRefreshRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const drillTimerRef = useRef<number | null>(null);
  const prevMoveCountRef = useRef(0);
  const prevDataMovesRef = useRef<string[]>([]);

  const isActive = mode === 'openings';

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
          // Store top SAN moves for out-of-book checking on the next move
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

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
      if (drillTimerRef.current) window.clearTimeout(drillTimerRef.current);
    };
  }, []);

  // Out-of-book detection & automatic opponent book reply in Drill mode
  useEffect(() => {
    if (!isActive) return;
    if (viewPly !== moves.length) return;

    const lastMove = moves[moves.length - 1];
    const justPlayedNewMove = moves.length > prevMoveCountRef.current;
    prevMoveCountRef.current = moves.length;

    // Wait for data matching current position before auto-replying
    if (isLoading || !data) return;

    // If user just moved and the resulting position has 0 games in the database, flag out-of-book
    const totalGames = data.white + data.draws + data.black;
    const isUserColor = subMode === 'drill' ? lastMove?.color === drillColor : true;
    const expectedSan = targetLine && moves.length <= targetLine.moves.length ? targetLine.moves[moves.length - 1] : null;
    const missedTarget = Boolean(subMode === "drill" && expectedSan && lastMove && lastMove.san !== expectedSan);
    const inTopMoves = prevDataMovesRef.current.length === 0 || prevDataMovesRef.current.includes(lastMove?.san ?? "");
    const leftTheory = missedTarget || (totalGames === 0 && data.moves.length === 0) || (subMode === "drill" && !targetLine && !inTopMoves && totalGames < 5);
    if (justPlayedNewMove && lastMove && isUserColor && leftTheory) { setOutOfBook({ playedSan: lastMove.san, topMoves: expectedSan ? [expectedSan] : prevDataMovesRef.current }); return; }
    if (false) {
      setOutOfBook({
        playedSan: lastMove.san,
        topMoves: prevDataMovesRef.current,
      });
      return;
    }

    // Clear out-of-book if back in book
    if (outOfBook && totalGames > 0) {
      setOutOfBook(null);
    }

    // Auto-play weighted book move when it is NOT the user's drill color
    if (subMode === 'drill' && !loadedMasterGame && turn !== drillColor && data.moves.length > 0 && !outOfBook) {
      if (drillTimerRef.current) window.clearTimeout(drillTimerRef.current);
      drillTimerRef.current = window.setTimeout(() => {
        const forcedSan = targetLine && moves.length < targetLine.moves.length ? targetLine.moves[moves.length] : null;
        const forcedMove = forcedSan ? data.moves.find((m) => m.san === forcedSan) : null;
        if (forcedMove) { onPlayUciMove(forcedMove.uci); } else if (!targetLine || moves.length >= targetLine.moves.length) { const pick = pickWeightedMove(data.moves); if (pick) onPlayUciMove(pick.uci); }
      }, 650);
    }
  }, [isActive, subMode, loadedMasterGame, viewPly, moves, turn, drillColor, data, isLoading, outOfBook, onPlayUciMove]);

  const handleChangeSubMode = useCallback(
    (next: OpeningSubMode) => {
      setSubMode(next);
      setOutOfBook(null);
      if (next === 'drill') {
        setLoadedMasterGame(null);
    setTargetLine(null);
        onResetBoard();
        prevMoveCountRef.current = 0;
        onSetOrientation(drillColor === 'b' ? 'black' : 'white');
        if (drillColor === 'b' && moves.length === 0) {
          // Will trigger auto-reply after 400ms via effect
          prevMoveCountRef.current = 0;
        }
      }
    },
    [drillColor, moves.length, onSetOrientation],
  );

  const handleChangeDrillColor = useCallback(
    (color: PlayerColor) => {
      setDrillColor(color);
      setOutOfBook(null);
      setLoadedMasterGame(null);
      onSetOrientation(color === 'b' ? 'black' : 'white');
      onResetBoard();
      prevMoveCountRef.current = 0;
    },
    [onResetBoard, onSetOrientation],
  );

  const handleRefresh = useCallback(() => {
    clearOpeningCacheForFen(viewedFen, db, timeRange);
    forceRefreshRef.current = true;
    setRefreshNonce((n) => n + 1);
  }, [viewedFen, db, timeRange]);

  const handleResetLine = useCallback(() => {
    setOutOfBook(null);
    setLoadedMasterGame(null);
    prevMoveCountRef.current = 0;
    onResetBoard();
    if (subMode === 'drill') {
      onSetOrientation(drillColor === 'b' ? 'black' : 'white');
    }
  }, [onResetBoard, onSetOrientation, subMode, drillColor]);

  const handleRetryOutOfBook = useCallback(() => {
    setOutOfBook(null);
    onUndoSingleMove();
  }, [onUndoSingleMove]);

  const handleLoadMasterGame = useCallback(
    async (game: OpeningGameRef) => {
      setIsLoadingGame(true);
      setMasterGameError(null);
      setOutOfBook(null);
      try {
        const pgn = await fetchMasterGamePgn(game.id);
        setLoadedMasterGame({
          id: game.id,
          title: `${game.white.name} vs ${game.black.name} (${game.year})`,
          pgn,
        });
        onLoadPgn(pgn);
      } catch (err) {
        setMasterGameError(
          err instanceof Error ? err.message : 'Unable to load master game PGN.',
        );
      } finally {
        setIsLoadingGame(false);
      }
    },
    [onLoadPgn],
  );

  const handleClearMasterGame = useCallback(() => {
    setLoadedMasterGame(null);
    setMasterGameError(null);
  }, []);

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

  return {
    db,
    setDb,
    timeRange,
    setTimeRange,
    subMode,
    setSubMode: handleChangeSubMode,
    targetLine,
    setTargetLine,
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
    isBookMove: Boolean(isActive && moves.length > 0 && !outOfBook && ((data && (data.white + data.draws + data.black > 0 || data.moves.length > 0)) || loadedMasterGame)),
    loadMasterGame: handleLoadMasterGame,
    clearMasterGame: handleClearMasterGame,
  };
}
