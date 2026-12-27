import { describe, expect, it } from 'vitest';
import {
  computeUpdatedClocks,
  generateRoomCode,
  getAssignedColor,
  validateAndComputeMoveUpdate,
  type ChessRoom,
} from './roomService';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function makeRoom(overrides: Partial<ChessRoom> = {}): ChessRoom {
  return {
    id: 'room-1',
    room_code: 'ABC123',
    white_player_id: 'white-uuid',
    black_player_id: 'black-uuid',
    fen: START_FEN,
    pgn: '',
    turn: 'w',
    white_time_ms: 600_000,
    black_time_ms: 600_000,
    status: 'active',
    winner: null,
    resigned_by: null,
    last_move_at: '2026-12-27T12:00:00.000Z',
    ...overrides,
  };
}

describe('roomService', () => {
  it('generates a 6-character uppercase room code', () => {
    const code = generateRoomCode();
    expect(code).toMatch(/^[A-Z0-9]{6}$/);
  });

  it('assigns player roles accurately', () => {
    const room = makeRoom();
    expect(getAssignedColor(room, 'white-uuid')).toBe('w');
    expect(getAssignedColor(room, 'black-uuid')).toBe('b');
    expect(getAssignedColor(room, 'other-uuid')).toBe('spectator');
  });

  it('updates only the active player clock', () => {
    const room = makeRoom({ turn: 'w', last_move_at: '2026-12-27T12:00:00.000Z' });
    const now = Date.parse('2026-12-27T12:00:05.000Z');
    const clocks = computeUpdatedClocks(room, now);
    expect(clocks.white_time_ms).toBe(595_000);
    expect(clocks.black_time_ms).toBe(600_000);
  });

  it('validates legality and turn before computing move update', () => {
    const room = makeRoom();
    const now = Date.parse('2026-12-27T12:00:03.000Z');

    const update = validateAndComputeMoveUpdate(room, 'white-uuid', 'e2', 'e4', undefined, now);
    expect(update.turn).toBe('b');
    expect(update.pgn).toContain('e4');
    expect(update.status).toBe('active');
    expect(update.winner).toBeNull();
    expect(update.white_time_ms).toBe(597_000);

    expect(() =>
      validateAndComputeMoveUpdate(room, 'black-uuid', 'e7', 'e5', undefined, now),
    ).toThrow(/not your turn/i);

    expect(() =>
      validateAndComputeMoveUpdate(room, 'other-uuid', 'e2', 'e4', undefined, now),
    ).toThrow(/spectators/i);

    expect(() =>
      validateAndComputeMoveUpdate(room, 'white-uuid', 'e2', 'e5', undefined, now),
    ).toThrow(/illegal/i);
  });

  it('detects checkmate and marks room finished with winner', () => {
    const room = makeRoom({
      pgn: '1. f3 e5 2. g4',
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2',
      turn: 'b',
    });

    const update = validateAndComputeMoveUpdate(room, 'black-uuid', 'd8', 'h4');
    expect(update.status).toBe('finished');
    expect(update.winner).toBe('b');
  });
});
