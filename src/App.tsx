import { useChessGame } from './hooks/useChessGame';
import { TopBar } from './components/TopBar';
import { BoardSection } from './components/BoardSection';
import { CoachPanel } from './components/CoachPanel';
import { PromotionModal } from './components/PromotionModal';
import { BlunderModal } from './components/BlunderModal';

export default function App() {
  const game = useChessGame();
  const previewSnap =
    game.previewActive && game.previewSnapshots.length > 0
      ? game.previewSnapshots[Math.max(0, Math.min(game.previewStep, game.previewSnapshots.length - 1))]
      : null;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <TopBar
        mode={game.mode}
        onModeChange={game.setMode}
        botElo={game.botElo}
        onBotEloChange={game.setBotElo}
        soundEnabled={game.soundEnabled}
        onToggleSound={() => game.setSoundEnabled((prev) => !prev)}
      />

      <main className="flex-1 mx-auto w-full max-w-7xl px-2.5 sm:px-5 py-3 sm:py-5">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(340px,0.85fr)] gap-4 sm:gap-6 items-start">
          {/* Board Column: 100% width on mobile portrait, left column on desktop */}
          <div className="w-full max-w-[660px] mx-auto lg:mx-0 lg:justify-self-center">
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
              roomState={game.roomState}
              canUndo={game.moves.length > 0 && game.mode !== 'online'}
              onSquareClick={game.handleSquareClick}
              onPieceDrop={game.handlePieceDrop}
              canDragPiece={game.canInteractWithPiece}
              onNewGame={() => game.newGame()}
              onFlipBoard={game.flipBoard}
              onUndo={game.undoMove}
              onAskHint={() => void game.requestHint()}
              onJumpToLive={() => game.jumpToPly(game.moves.length)}
              onStepPreview={game.stepPreview}
              onExitPreview={game.togglePreview}
              onCreateRoom={(color) => void game.createRoom(color)}
              onJoinRoom={(code) => void game.joinRoom(code)}
              onLeaveRoom={game.leaveRoom}
              onResignRoom={game.resignRoom}
            />
          </div>

          {/* AI Chess Coach Panel: stacked below board on mobile, right sidebar on desktop */}
          <div className="w-full min-w-0 lg:sticky lg:top-4">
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
            />
          </div>
        </div>
      </main>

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
