export type GameMode = 'coach' | 'bot' | 'pass' | 'online' | 'openings';

export type PlayerColor = 'w' | 'b';

export type MoveClassification =
  | 'brilliant'
  | 'best'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export interface CoachInsight {
  headline: string;
  explanation: string;
  tacticalTheme: string;
  keySquare: string;
  followUpTip: string;
  source?: 'move' | 'hint';
  moveSan?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'coach';
  text: string;
  keySquare?: string;
  followUpTip?: string;
  timestamp: number;
}

export interface MoveRecord {
  ply: number;
  moveNumber: number;
  color: PlayerColor;
  san: string;
  from: string;
  to: string;
  piece: string;
  captured?: string;
  promotion?: string;
  fenBefore: string;
  fenAfter: string;
  evalBeforeCp: number | null;
  evalAfterCp: number | null;
  evalDisplay: string;
  classification: MoveClassification | null;
  bestMoveSan?: string;
  bestLineSan?: string[];
  bestLineUci?: string[];
  centipawnLoss?: number;
}

export interface EngineScore {
  /** Score from White's perspective in centipawns (positive favors White). */
  cp: number;
  /** Mate distance from White's perspective (+M means White mates, -M means Black mates). */
  mate: number | null;
  /** Formatted string such as "+1.4", "-0.6", "0.0", "M3", "-M2". */
  display: string;
}

export interface EngineLine {
  score: EngineScore;
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  pvSan: string[];
  pvUci: string[];
  depth: number;
}

export interface PendingPromotion {
  from: string;
  to: string;
  color: PlayerColor;
}

export interface PendingBlunder {
  moveSan: string;
  from: string;
  to: string;
  evalBefore: string;
  evalAfter: string;
  winProbLoss: number;
  bestMoveSan: string | null;
  pvSan: string[];
  insight: CoachInsight | null;
  isLoading: boolean;
  error: string | null;
}

export interface OnlineRoomState {
  status: 'idle' | 'connecting' | 'connected' | 'error';
  roomCode: string | null;
  assignedColor: PlayerColor | 'spectator' | null;
  whiteConnected: boolean;
  blackConnected: boolean;
  spectatorCount: number;
  error: string | null;
  resignedBy: PlayerColor | null;
}

export interface GameOverInfo {
  title: string;
  reason: string;
  winner: PlayerColor | 'draw';
}

export type OpeningDatabase = 'masters' | 'lichess';
export type OpeningTimeRange = 'all' | 'recent';
export type OpeningSubMode = 'explore' | 'drill';

export interface OpeningMoveStat {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  averageRating?: number;
}

export interface OpeningGameRef {
  id: string;
  winner: 'white' | 'black' | null;
  white: { name: string; rating: number };
  black: { name: string; rating: number };
  year: number;
  month?: string;
}

export interface OpeningExplorerData {
  white: number;
  draws: number;
  black: number;
  moves: OpeningMoveStat[];
  recentGames?: OpeningGameRef[];
  topGames?: OpeningGameRef[];
  opening?: { eco: string; name: string } | null;
  source?: 'live' | 'cache' | 'offline';
}

