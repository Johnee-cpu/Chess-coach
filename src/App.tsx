import { useEffect, useState } from 'react';
import { useChessGame } from './hooks/useChessGame';
import { TopBar } from './components/TopBar';
import { BoardSection } from './components/BoardSection';
import { CoachPanel } from './components/CoachPanel';
import { PromotionModal } from './components/PromotionModal';
import { BlunderModal } from './components/BlunderModal';
import { SplashScreen } from './components/SplashScreen';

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

  // Auto-peek coach drawer on blunder or mistake
  useEffect(() => {
    const classification = game.activeMoveRecord?.classification;
    if (classification === 'blunder' || classification === 'mistake') {
      setIsDrawerOpen(true);
    }
  }, [game.activeMoveRecord?.classification]);

  const previewSnap =
    game.previewActive && game.previewSnapshots.length > 0
      ? game.previewSnapshots[Math.max(0, Math.min(game.previewStep, game.previewSnapshots.length - 1))]
      : null;

  return (
    <div className="h-[100dvh] overflow-hidden bg-slate-950 text-slate-100 flex flex-col">
      {showSplash && <SplashScreen onFinish={handleSplashFinish} />}

      <TopBar
        mode={game.mode}
        onModeChange={game.setMode}
        botElo={game.botElo}
        onBotEloChange={game.setBotElo}
        soundEnabled={game.soundEnabled}
        onToggleSound={() => game.setSoundEnabled((prev) => !prev)}
      />

      <main className="flex-1 flex flex-col lg:flex-row lg:overflow-hidden w-full max-w-7xl mx-auto lg:px-6 lg:py-5 overflow-hidden">
        {/* Board Section: Always visible and stationary */}
        <div className="w-full lg:w-[1.2fr] flex flex-col">
          <BoardSection
            mode={game.mode}
            botElo={game.botElo}
            playerColor={game.playerColor}
            orientation={game.orientation}
            displayFen={game.displayFen}
            turn={game.turn}
            isViewingLatest={game.isViewingLatest}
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
            previewMoveSan={previewSnap?.san ?? null}
            isCoachLoading={game.isCoachLoading}
            coachInsight={game.coachInsight}
            activeMoveRecord={game.activeMoveRecord}
            roomState={game.roomState}
            canUndo={game.moves.length > 0 && game.mode !== 'online'}
            onSquareClick={game.handleSquareClick}
            onPieceDrop={game.handlePieceDrop}
            canDragPiece={game.canInteractWithPiece}
            onNewGame={() => game.newGame()}
            onFlipBoard={game.flipBoard}
            onUndo={game.undoMove}
            onAskHint={() => {
              void game.requestHint();
              setIsDrawerOpen(true);
            }}
            onJumpToLive={() => game.jumpToPly(game.moves.length)}
            onStepPreview={game.stepPreview}
            onExitPreview={game.togglePreview}
            onCreateRoom={(color) => void game.createRoom(color)}
            onJoinRoom={(code) => void game.joinRoom(code)}
            onLeaveRoom={game.leaveRoom}
            onResignRoom={game.resignRoom}
            onOpenDrawer={() => setIsDrawerOpen(true)}
            onSendQuestion={(q) => {
              void game.sendCoachQuestion(q);
              setIsDrawerOpen(true);
            }}
          />
        </div>

        {/* Coach Panel: Sidebar on desktop, Drawer on mobile */}
        <div
          className={`
            fixed inset-x-0 bottom-0 z-40 transform transition-transform duration-300 ease-in-out bg-slate-900 border-t border-slate-800 rounded-t-3xl
            lg:relative lg:inset-auto lg:z-0 lg:translate-y-0 lg:flex-1 lg:bg-transparent lg:border-t-0 lg:rounded-none lg:ml-6 lg:h-full
            ${isDrawerOpen ? 'translate-y-0' : 'translate-y-full lg:translate-y-0'}
            max-h-[85vh] lg:max-h-full flex flex-col
          `}
        >
          {/* Drawer Handle (Mobile Only) */}
          <div
            className="lg:hidden w-full flex justify-center py-3 cursor-pointer"
            onClick={() => setIsDrawerOpen(false)}
          >
            <div className="w-12 h-1.5 bg-slate-700 rounded-full" />
          </div>

          <div className="flex-1 overflow-hidden">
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
        </div>
      </main>

      {/* Backdrop for mobile drawer */}
      {isDrawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-30 bg-black/60 backdrop-blur-sm transition-opacity"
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
    </div>
  );
}
