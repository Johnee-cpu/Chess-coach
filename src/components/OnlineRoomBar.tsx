import { useState } from 'react';
import { Check, Copy, Flag, LogOut, Plus, Users } from 'lucide-react';
import type { OnlineRoomState, PlayerColor } from '../types/chess';

interface OnlineRoomBarProps {
  roomState: OnlineRoomState;
  onCreateRoom: (color: PlayerColor) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onResignRoom: () => void;
  isGameOver: boolean;
}

export function OnlineRoomBar({
  roomState,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onResignRoom,
  isGameOver,
}: OnlineRoomBarProps) {
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);

  const handleCopyInvite = async () => {
    if (!roomState.roomCode) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}?room=${roomState.roomCode}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      try {
        await navigator.clipboard.writeText(roomState.roomCode);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      } catch {
        // ignore clipboard denial
      }
    }
  };

  if (roomState.status === 'connected' && roomState.roomCode) {
    const roleLabel =
      roomState.assignedColor === 'w'
        ? 'White'
        : roomState.assignedColor === 'b'
          ? 'Black'
          : 'Spectator';
    const opponentOnline =
      roomState.assignedColor === 'w'
        ? roomState.blackConnected
        : roomState.assignedColor === 'b'
          ? roomState.whiteConnected
          : roomState.whiteConnected && roomState.blackConnected;

    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
          <Users className="h-4 w-4 text-amber-400 shrink-0" />
          <span className="font-mono text-sm font-semibold tracking-wider text-slate-50">
            {roomState.roomCode}
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>Playing {roleLabel}</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className={opponentOnline ? 'text-emerald-300' : 'text-amber-300'}>
            {opponentOnline ? 'Opponent connected' : 'Waiting for opponent'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopyInvite}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy Link'}
          </button>

          {roomState.assignedColor !== 'spectator' && !isGameOver && (
            <button
              type="button"
              onClick={onResignRoom}
              title="Resign game"
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 text-xs font-medium text-rose-300 hover:bg-rose-500/15 hover:border-rose-500/40 transition-colors cursor-pointer"
            >
              <Flag className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Resign</span>
            </button>
          )}

          <button
            type="button"
            onClick={onLeaveRoom}
            title="Leave room"
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 bg-transparent px-2.5 text-xs font-medium text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Leave</span>
          </button>
        </div>

        {roomState.error && (
          <p className="w-full text-xs text-rose-300 mt-1">{roomState.error}</p>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-amber-400" />
          <span className="text-sm font-semibold text-slate-100">Live Online Room</span>
        </div>
        <button
          type="button"
          disabled={roomState.status === 'connecting'}
          onClick={() => onCreateRoom('w')}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60 transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          {roomState.status === 'connecting' ? 'Connecting…' : 'Create Room'}
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onJoinRoom(joinCode);
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={joinCode}
          onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 8))}
          placeholder="Enter room code (e.g. K7Q2M9)"
          aria-label="Room code"
          className="min-h-[40px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 font-mono text-xs tracking-wider text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={roomState.status === 'connecting' || joinCode.trim().length < 4}
          className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-800 px-4 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
        >
          Join
        </button>
      </form>

      {roomState.error && (
        <p className="text-xs text-rose-300" role="alert">
          {roomState.error}
        </p>
      )}
    </div>
  );
}
