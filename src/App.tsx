import { useEffect, useState } from 'react';
import { ActionButtons } from './components/ActionButtons';
import { BlunderModal } from './components/BlunderModal';
import { BoardSection } from './components/BoardSection';
import { CoachPanel } from './components/CoachPanel';
import { GameReviewPanel } from './components/GameReviewPanel';
import { OnlineRoomBar } from './components/OnlineRoomBar';
import { OpeningExplorerPanel } from './components/OpeningExplorerPanel';
import { OutOfBookModal } from './components/OutOfBookModal';
import { PromotionModal } from './components/PromotionModal';
import { SplashScreen } from './components/SplashScreen';
import { TopBar } from './components/TopBar';
import { useChessGame } from './hooks/useChessGame';
import { useOpeningExplorer } from './hooks/useOpeningExplorer';

export default function App() {
  const game = useChessGame();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [showSplash, setShowSplash] = useState(() => {
    return !sessionStorage.getItem('knightline_splash_shown');
  });

  const handleSplashFinish = () => {
    setShowSplash(false);
    sessionStorage.setItem('knightline_splash_shown', 'true');
  };

  const isLiveOnlineMatch = (game.mode === 'online' || game.mode === 'pass') && !game.gameOver;
  const explorer = useOpeningExplorer({
    mode: game.mode,
    viewedFen: game.displayFen,
    turn: game.turn,
    moves: game.moves,
    viewPly: game.viewPly,
    onPlayUciMove: game.playUciMove,
    onUndoSingleMove: game.undoMove,
    onResetBoard: () => game.newGame(),
    onLoadPgn: game.loadPgnPosition,
    onSetOrientation: (target) => {
      if (game.orientation !== target) game.flipBoard();
    },
  });

  useEffect(() => {
    if (game.gameOver) setIsDrawerOpen(true);
  }, [game.gameOver]);

  // Auto-peek coach drawer on blunder or mistake (never during live online or Pass & Play matches)
  useEffect(() => {
    if (isLiveOnlineMatch) return;
    const classification = game.activeMoveRecord?.classification;
    if (classification === 'blunder' || classification === 'mistake') {
      setIsDrawerOpen(true);
    }
  }, [game.activeMoveRecord?.classification, isLiveOnlineMatch]);

  const previewSnap =
    game.previewActive && game.previewSnapshots.length > 0
      ? game.previewSnapshots[Math.max(0, Math.min(game.previewStep, game.previewSnapshots.length - 1))]
      : null;

  const canUndo = game.moves.length > 0 && game.mode !== 'online';
  const handleAskHint = () => {
    if (isLiveOnlineMatch) return;
    void game.requestHint();
    setIsDrawerOpen(true);
  };

  return (
    <div className="h-[100dvh] overflow-hidden bg-slate-950 text-slate-100 flex flex-col">
      {showSplash && <SplashScreen onFinish={handleSplashFinish} />}

      <div className="phone-landscape-hide-drawer">
        <TopBar
          mode={game.mode}
          onModeChange={game.setMode}
          botElo={game.botElo}
          onBotEloChange={game.setBotElo}
          soundEnabled={game.soundEnabled}
          onToggleSound={() => game.setSoundEnabled((prev) => !prev)}
        />
      </div>

      <main className="flex-1 flex flex-col lg:flex-row lg:overflow-hidden w-full max-w-none mx-0 lg:px-0 lg:py-0 overflow-hidden phone-landscape-shell">
        {/* Board Section: Always visible and stationary, flush edge-to-edge */}
        <div className="w-full lg:w-auto lg:shrink-0 flex flex-col phone-landscape-board">
          <BoardSection
            mode={game.mode}
            botElo={game.botElo}
            playerColor={game.playerColor}
            orientation={game.orientation}
            displayFen={game.displayFen}
            turn={game.turn}
            isViewingLatest={game.isViewingLatest}
            moves={game.moves}
            viewPly={game.viewPly}
            totalPlies={game.moves.length}
            isBotThinking={game.isBotThinking}
            isEvaluating={game.isEvaluating}
            score={game.currentEval.score}
            gameOver={game.gameOver}
            selectedSquare={game.selectedSquare}
            legalTargets={game.legalTargets}
            captureTargets={game.captureTargets}
            lastMoveHighlight={game.lastMoveHighlight}
            checkSquare={game.checkSquare}
            highlightedKeySquare={game.highlightedKeySquare}
            previewActive={game.previewActive}
            previewStep={game.previewStep}
            previewTotal={game.previewSnapshots.length}
            previewArrow={game.previewArrow}
            openingArrows={explorer.topArrows}
            isBookMove={explorer.isBookMove}
            activeOpeningName={explorer.targetLine?.name ?? explorer.data?.opening?.name}
            previewMoveSan={previewSnap?.san ?? null}
            isCoachLoading={game.isCoachLoading}
            coachInsight={game.coachInsight}
            activeMoveRecord={game.activeMoveRecord}
            roomState={game.roomState}
            canUndo={canUndo}
            onSquareClick={game.handleSquareClick}
            onPieceDrop={game.handlePieceDrop}
            canDragPiece={game.canInteractWithPiece}
            onNewGame={() => game.newGame()}
            onFlipBoard={game.flipBoard}
            onUndo={game.undoMove}
            onAskHint={handleAskHint}
            onJumpToLive={() => game.jumpToPly(game.moves.length)}
            onJumpToPly={game.jumpToPly}
            onStepPreview={game.stepPreview}
            onExitPreview={game.togglePreview}
            onCreateRoom={(color) => void game.createRoom(color)}
            onJoinRoom={(code) => void game.joinRoom(code)}
            onLeaveRoom={game.leaveRoom}
            onResignRoom={game.resignRoom}
            onResignGame={game.resignGame}
            onOpenDrawer={() => {
              if (!isLiveOnlineMatch) setIsDrawerOpen(true);
            }}
            onSendQuestion={(q) => {
              if (isLiveOnlineMatch) return;
              void game.sendCoachQuestion(q);
              setIsDrawerOpen(true);
            }}
          />
        </div>

        {/* Right Panel / Mobile Drawer: flush against chessboard on desktop */}
        <div
          className={`
            fixed inset-x-0 bottom-0 z-40 transform transition-transform duration-300 ease-in-out bg-slate-900 border-t border-slate-800 rounded-t-3xl
            lg:relative lg:inset-auto lg:z-0 lg:translate-y-0 lg:flex-1 lg:bg-slate-900 lg:border-t-0 lg:border-l lg:border-slate-800 lg:rounded-none lg:ml-0 lg:h-full
            ${isDrawerOpen && !isLiveOnlineMatch ? 'translate-y-0' : 'translate-y-full lg:translate-y-0'}
            max-h-[85vh] lg:max-h-full flex flex-col phone-landscape-panel
          `}
        >
          {/* Drawer Handle (Portrait Mobile Only) */}
          <div
            className="lg:hidden w-full flex justify-center py-3 cursor-pointer phone-landscape-hide-drawer"
            onClick={() => setIsDrawerOpen(false)}
          >
            <div className="w-12 h-1.5 bg-slate-700 rounded-full" />
          </div>

          {/* Mobile Landscape Right-Column Controls: TopBar + Online bar + Action buttons */}
          <div className="phone-landscape-panel-topbar shrink-0 space-y-1">
            <TopBar
              mode={game.mode}
              onModeChange={game.setMode}
              botElo={game.botElo}
              onBotEloChange={game.setBotElo}
              soundEnabled={game.soundEnabled}
              onToggleSound={() => game.setSoundEnabled((prev) => !prev)}
            />
            {game.mode === 'online' && (
              <OnlineRoomBar
                roomState={game.roomState}
                onCreateRoom={(color) => void game.createRoom(color)}
                onJoinRoom={(code) => void game.joinRoom(code)}
                onLeaveRoom={game.leaveRoom}
                onResignRoom={game.resignRoom}
                isGameOver={Boolean(game.gameOver)}
              />
            )}
            <ActionButtons
              mode={game.mode}
              gameOver={game.gameOver}
              totalPlies={game.moves.length}
              canUndo={canUndo}
              isLiveOnlineMatch={isLiveOnlineMatch}
              isCoachLoading={game.isCoachLoading}
              onNewGame={() => game.newGame()}
              onFlipBoard={game.flipBoard}
              onUndo={game.undoMove}
              onResignGame={game.resignGame}
              onAskHint={handleAskHint}
            />
          </div>

          <div className="flex-1 min-h-0 overflow-hidden phone-landscape-panel-content">
            {isLiveOnlineMatch ? (
              <div className="h-full overflow-y-auto p-4 flex flex-col gap-3">
                <div className="rounded-2xl border border-emerald-500/30 bg-slate-900/90 p-4 text-center space-y-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
                    Fair-Play Mode Active
                  </div>
                  <h3 className="text-base font-bold text-slate-100">
                    {game.mode === 'pass' ? 'Pass & Play (2-Player)' : 'Live Online Match'}
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Engine evaluations, move hints, and AI Chess Coach commentary are disabled during active matches. Full Stockfish &amp; AI Coach post-game analysis unlocks automatically when the match ends or either player resigns.
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                    Move History ({game.moves.length} plies)
                  </h4>
                  {game.moves.length === 0 ? (
                    <p className="text-xs text-slate-500">No moves played yet.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5 text-xs font-mono text-slate-200">
                      {game.moves.map((m, idx) => (
                        <div key={idx} className="px-2 py-1 rounded bg-slate-800/70">
                          {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ` : ''}
                          {m.san}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : game.mode === 'openings' ? (
              <div className="h-full overflow-y-auto">
                <OpeningExplorerPanel
                  db={explorer.db}
                  timeRange={explorer.timeRange}
                  subMode={explorer.subMode}
                  drillColor={explorer.drillColor}
                  targetLine={explorer.targetLine}
                  isTargetLineComplete={explorer.isTargetLineComplete}
                  data={explorer.data}
                  isLoading={explorer.isLoading}
                  moves={game.moves}
                  viewPly={game.viewPly}
                  loadedMasterGame={explorer.loadedMasterGame}
                  isLoadingGame={explorer.isLoadingGame}
                  masterGameError={explorer.masterGameError}
                  isExplaining={game.isCoachLoading}
                  onChangeDb={explorer.setDb}
                  onChangeTimeRange={explorer.setTimeRange}
                  onChangeSubMode={explorer.setSubMode}
                  onChangeDrillColor={explorer.setDrillColor}
                  onRefresh={explorer.refresh}
                  onJumpToPly={game.jumpToPly}
                  onResetLine={explorer.resetLine}
                  onSelectOpeningLine={explorer.selectOpeningLine}
                  onSelectTargetLine={explorer.setTargetLine}
                  onStudyMasterMove={(prompt) => {
                    void game.sendCoachQuestion(prompt);
                    setIsDrawerOpen(true);
                  }}
                  onLoadMasterGame={explorer.loadMasterGame}
                  onClearMasterGame={explorer.clearMasterGame}
                />
              </div>
            ) : (
              <div className="h-full overflow-y-auto space-y-3 p-2 slate-scroll">
                {game.gameOver && (
                  <GameReviewPanel
                    moves={game.moves}
                    viewPly={game.viewPly}
                    onJumpToPly={game.jumpToPly}
                    onAskCoachAboutMove={() => void game.requestHint()}
                  />
                )}
                <CoachPanel
                  activeMoveRecord={game.activeMoveRecord}
                  moves={game.moves}
                  viewPly={game.viewPly}
                  coachInsight={game.coachInsight}
                  isCoachLoading={game.isCoachLoading}
                  coachError={game.coachError}
                  suggestedLine={game.suggestedLineData}
                  previewActive={game.previewActive}
                  chatMessages={game.chatMessages}
                  isChatLoading={game.isChatLoading}
                  chatError={game.chatError}
                  onTogglePreview={game.togglePreview}
                  onJumpToPly={game.jumpToPly}
                  onHighlightKeySquare={game.pulseKeySquare}
                  onRetryCoach={game.retryLastCoachRequest}
                  onAskHint={() => void game.requestHint()}
                  onSendQuestion={(q) => void game.sendCoachQuestion(q)}
                  onCloseDrawer={() => setIsDrawerOpen(false)}
                  onUndoBlunder={() => {
                    game.undoBlunderMove();
                    setIsDrawerOpen(false);
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Backdrop for portrait mobile drawer */}
      {isDrawerOpen && !isLiveOnlineMatch && (
        <div
          className="lg:hidden phone-landscape-hide fixed inset-0 z-30 bg-black/60 backdrop-blur-sm transition-opacity"
          onClick={() => setIsDrawerOpen(false)}
        />
      )}

      <PromotionModal
        pending={game.pendingPromotion}
        onSelect={game.confirmPromotion}
        onCancel={game.cancelPromotion}
      />

      <BlunderModal
        blunder={game.pendingBlunder}
        onUndo={game.undoBlunderMove}
        onConfirm={game.confirmBlunderMove}
      />

      <OutOfBookModal
        alert={explorer.outOfBook}
        db={explorer.db}
        targetLineName={explorer.targetLine?.name}
        onUndoAndReturn={explorer.retryOutOfBook}
        onContinue={explorer.dismissOutOfBook}
      />
    </div>
  );
}
