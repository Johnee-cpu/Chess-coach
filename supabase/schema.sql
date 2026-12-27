-- Supabase schema for realtime online multiplayer chess rooms
create table if not exists public.chess_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  white_player_id text not null,
  black_player_id text,
  fen text not null default 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  pgn text not null default '',
  turn text not null default 'w' check (turn in ('w', 'b')),
  white_time_ms integer not null default 600000,
  black_time_ms integer not null default 600000,
  status text not null default 'waiting' check (status in ('waiting', 'active', 'finished')),
  winner text check (winner in ('w', 'b', 'draw')),
  resigned_by text check (resigned_by in ('w', 'b')),
  last_move_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_chess_rooms_room_code on public.chess_rooms (room_code);

-- Enable Realtime updates for chess_rooms
alter publication supabase_realtime add table public.chess_rooms;

-- Row Level Security: allow public read/create/update for anonymous room-code multiplayer
alter table public.chess_rooms enable row level security;

drop policy if exists "Allow public read chess_rooms" on public.chess_rooms;
create policy "Allow public read chess_rooms"
  on public.chess_rooms for select
  using (true);

drop policy if exists "Allow public insert chess_rooms" on public.chess_rooms;
create policy "Allow public insert chess_rooms"
  on public.chess_rooms for insert
  with check (true);

drop policy if exists "Allow public update chess_rooms" on public.chess_rooms;
create policy "Allow public update chess_rooms"
  on public.chess_rooms for update
  using (true)
  with check (true);
