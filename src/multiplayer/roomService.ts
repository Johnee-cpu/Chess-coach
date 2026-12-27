import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { Chess, type PieceSymbol } from 'chess.js';
import type { PlayerColor } from '../types/chess';

export type RoomStatus = 'waiting' | 'active' | 'finished';

export interface ChessRoom {
  id: string;
  room_code: string;
  white_player_id: string;
  black_player_id: string | null;
  fen: string;
  pgn: string;
  turn: PlayerColor;
  white_time_ms: number;
  black_time_ms: number;
  status: RoomStatus;
  winner: PlayerColor | 'draw' | null;
  resigned_by: PlayerColor | null;
  last_move_at: string;
  created_at?: string;
  updated_at?: string;
}

export type AssignedRole = PlayerColor | 'spectator';

export interface JoinRoomResult {
  room: ChessRoom;
  role: AssignedRole;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const INITIAL_CLOCK_MS = 10 * 60 * 1000;
const PLAYER_ID_STORAGE_KEY = 'knightline_player_uuid';
const INITIAL_FEN = new Chess().fen();

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (cachedClient) return cachedClient;
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment.',
    );
  }

  cachedClient = createClient(supabaseUrl, supabaseAnonKey);
  return cachedClient;
}

export function generateRoomCode(length = 6): string {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    const idx = Math.floor(Math.random() * ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[idx];
  }
  return code;
}

export function getOrCreatePlayerId(): string {
  try {
    const existing = localStorage.getItem(PLAYER_ID_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `p_${Math.random().toString(36).slice(2, 12)}_${Date.now().toString(36)}`;
    localStorage.setItem(PLAYER_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `p_${Math.random().toString(36).slice(2, 12)}_${Date.now().toString(36)}`;
  }
}

export function getAssignedColor(room: ChessRoom, playerId: string): AssignedRole {
  if (room.white_player_id === playerId) return 'w';
  if (room.black_player_id === playerId) return 'b';
  return 'spectator';
}

export function computeUpdatedClocks(
  room: Pick<ChessRoom, 'turn' | 'white_time_ms' | 'black_time_ms' | 'last_move_at'>,
  nowMs: number = Date.now(),
): { white_time_ms: number; black_time_ms: number } {
  const lastMs = Date.parse(room.last_move_at);
  const elapsed = Number.isFinite(lastMs) ? Math.max(0, nowMs - lastMs) : 0;
  if (room.turn === 'w') {
    return {
      white_time_ms: Math.max(0, room.white_time_ms - elapsed),
      black_time_ms: room.black_time_ms,
    };
  }
  return {
    white_time_ms: room.white_time_ms,
    black_time_ms: Math.max(0, room.black_time_ms - elapsed),
  };
}

export function validateAndComputeMoveUpdate(
  room: ChessRoom,
  playerId: string,
  from: string,
  to: string,
  promotion?: PieceSymbol,
  nowMs: number = Date.now(),
): {
  fen: string;
  pgn: string;
  turn: PlayerColor;
  white_time_ms: number;
  black_time_ms: number;
  status: RoomStatus;
  winner: PlayerColor | 'draw' | null;
  last_move_at: string;
  updated_at: string;
} {
  if (room.status === 'finished') {
    throw new Error('This match is already finished.');
  }

  const role = getAssignedColor(room, playerId);
  if (role === 'spectator') {
    throw new Error('Spectators cannot submit moves.');
  }

  const game = new Chess();
  if (room.pgn && room.pgn.trim().length > 0) {
    game.loadPgn(room.pgn);
  } else if (room.fen) {
    game.load(room.fen);
  }

  if (game.turn() !== role) {
    throw new Error('It is not your turn.');
  }

  let moved;
  try {
    moved = game.move({ from, to, promotion });
  } catch {
    throw new Error('Illegal move.');
  }
  if (!moved) {
    throw new Error('Illegal move.');
  }

  const clocks = computeUpdatedClocks(room, nowMs);

  let status: RoomStatus = room.black_player_id ? 'active' : 'waiting';
  let winner: PlayerColor | 'draw' | null = null;

  if (game.isCheckmate()) {
    status = 'finished';
    winner = role;
  } else if (game.isGameOver()) {
    status = 'finished';
    winner = 'draw';
  }

  const nowIso = new Date(nowMs).toISOString();
  return {
    fen: game.fen(),
    pgn: game.pgn(),
    turn: game.turn(),
    white_time_ms: clocks.white_time_ms,
    black_time_ms: clocks.black_time_ms,
    status,
    winner,
    last_move_at: nowIso,
    updated_at: nowIso,
  };
}

export async function createRoom(
  playerId: string = getOrCreatePlayerId(),
  client: SupabaseClient = getSupabaseClient(),
): Promise<JoinRoomResult> {
  const room_code = generateRoomCode(6);
  const nowIso = new Date().toISOString();

  const { data, error } = await client
    .from('chess_rooms')
    .insert({
      room_code,
      white_player_id: playerId,
      black_player_id: null,
      fen: INITIAL_FEN,
      pgn: '',
      turn: 'w',
      white_time_ms: INITIAL_CLOCK_MS,
      black_time_ms: INITIAL_CLOCK_MS,
      status: 'waiting',
      winner: null,
      resigned_by: null,
      last_move_at: nowIso,
      updated_at: nowIso,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Failed to create online room.');
  }

  return {
    room: data as ChessRoom,
    role: 'w',
  };
}

export async function joinRoom(
  roomCode: string,
  playerId: string = getOrCreatePlayerId(),
  client: SupabaseClient = getSupabaseClient(),
): Promise<JoinRoomResult> {
  const cleanedCode = roomCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,8}$/.test(cleanedCode)) {
    throw new Error('Enter a valid 6-character room code.');
  }

  const { data, error } = await client
    .from('chess_rooms')
    .select('*')
    .eq('room_code', cleanedCode)
    .single();

  if (error || !data) {
    throw new Error(`Room "${cleanedCode}" not found.`);
  }

  const room = data as ChessRoom;

  // Already a player in this room
  if (room.white_player_id === playerId) {
    return { room, role: 'w' };
  }
  if (room.black_player_id === playerId) {
    return { room, role: 'b' };
  }

  // Open Black seat
  if (!room.black_player_id && room.status !== 'finished') {
    const nowIso = new Date().toISOString();
    const { data: updated, error: updateError } = await client
      .from('chess_rooms')
      .update({
        black_player_id: playerId,
        status: 'active',
        last_move_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', room.id)
      .select('*')
      .single();

    if (updateError || !updated) {
      throw new Error(updateError?.message || 'Could not join room.');
    }

    return {
      room: updated as ChessRoom,
      role: 'b',
    };
  }

  // Room is full -> join as spectator
  return {
    room,
    role: 'spectator',
  };
}

export async function submitOnlineMove(
  room: ChessRoom,
  from: string,
  to: string,
  promotion?: PieceSymbol,
  playerId: string = getOrCreatePlayerId(),
  client: SupabaseClient = getSupabaseClient(),
): Promise<ChessRoom> {
  const update = validateAndComputeMoveUpdate(room, playerId, from, to, promotion);

  const { data, error } = await client
    .from('chess_rooms')
    .update(update)
    .eq('id', room.id)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Failed to submit move.');
  }

  return data as ChessRoom;
}

export async function resignOnlineRoom(
  room: ChessRoom,
  playerColor: PlayerColor,
  client: SupabaseClient = getSupabaseClient(),
): Promise<ChessRoom> {
  const winner: PlayerColor = playerColor === 'w' ? 'b' : 'w';
  const nowIso = new Date().toISOString();

  const { data, error } = await client
    .from('chess_rooms')
    .update({
      status: 'finished',
      winner,
      resigned_by: playerColor,
      updated_at: nowIso,
    })
    .eq('id', room.id)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Failed to resign.');
  }

  return data as ChessRoom;
}

export async function resetOnlineRoom(
  room: ChessRoom,
  client: SupabaseClient = getSupabaseClient(),
): Promise<ChessRoom> {
  const nowIso = new Date().toISOString();
  const status: RoomStatus = room.black_player_id ? 'active' : 'waiting';

  const { data, error } = await client
    .from('chess_rooms')
    .update({
      fen: INITIAL_FEN,
      pgn: '',
      turn: 'w',
      white_time_ms: INITIAL_CLOCK_MS,
      black_time_ms: INITIAL_CLOCK_MS,
      status,
      winner: null,
      resigned_by: null,
      last_move_at: nowIso,
      updated_at: nowIso,
    })
    .eq('id', room.id)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Failed to reset room.');
  }

  return data as ChessRoom;
}

export function subscribeToRoom(
  roomId: string,
  onUpdate: (room: ChessRoom) => void,
  client: SupabaseClient = getSupabaseClient(),
): () => void {
  const channel: RealtimeChannel = client
    .channel(`chess_room:${roomId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'chess_rooms',
        filter: `id=eq.${roomId}`,
      },
      (payload) => {
        if (payload.new) {
          onUpdate(payload.new as ChessRoom);
        }
      },
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}
