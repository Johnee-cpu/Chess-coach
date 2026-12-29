import React, { useState, useMemo } from 'react';
import { ECO_OPENINGS } from '../data/ecoOpenings';

import type { EcoOpening } from '../data/ecoOpenings';

interface OpeningSearchBoxProps {
  onSelectMoves: (moves: string[]) => void;
  onSelectOpening?: (opening: EcoOpening) => void;
  query?: string;
  onQueryChange?: (q: string) => void;
}

export const OpeningSearchBox: React.FC<OpeningSearchBoxProps> = ({
  onSelectMoves,
  onSelectOpening,
  query: externalQuery,
  onQueryChange,
}) => {
  const [internalQuery, setInternalQuery] = useState('');
  const query = externalQuery !== undefined ? externalQuery : internalQuery;
  const setQuery = (val: string) => {
    setInternalQuery(val);
    onQueryChange?.(val);
  };

  const filteredOpenings = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (trimmed.length < 1) return [];

    const matches = ECO_OPENINGS.filter(
      (op) =>
        op.eco.toLowerCase().includes(trimmed) ||
        op.name.toLowerCase().includes(trimmed)
    );

    matches.sort((a, b) => {
      const aPrefix =
        a.eco.toLowerCase().startsWith(trimmed) || a.name.toLowerCase().startsWith(trimmed);
      const bPrefix =
        b.eco.toLowerCase().startsWith(trimmed) || b.name.toLowerCase().startsWith(trimmed);
      if (aPrefix && !bPrefix) return -1;
      if (!aPrefix && bPrefix) return 1;
      return 0;
    });

    return matches.slice(0, 25);
  }, [query]);

  return (
    <div className="relative w-full">
      <div className="relative flex items-center">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder='Search opening or ECO, e.g. "S" or "B90"...'
          aria-label="Search opening or ECO code"
          className="w-full bg-slate-950 text-slate-100 text-xs sm:text-sm rounded-lg px-3 py-2 pr-8 border border-slate-700 focus:outline-none focus:border-amber-400 placeholder-slate-400"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute right-2 text-slate-400 hover:text-slate-200 text-sm px-1 cursor-pointer"
            title="Clear search"
          >
            ✕
          </button>
        )}
      </div>

      {filteredOpenings.length > 0 && (
        <div className="absolute z-50 mt-1 w-full bg-slate-900 border border-slate-700 rounded-lg shadow-lg max-h-60 overflow-y-auto slate-scroll">
          {filteredOpenings.map((op, idx) => (
            <button
              key={`${op.eco}-${idx}`}
              type="button"
              onClick={() => {
                if (onSelectOpening) {
                  onSelectOpening(op);
                } else {
                  onSelectMoves(op.moves);
                }
                setQuery('');
              }}
              className="w-full text-left px-3 py-2 text-xs hover:bg-slate-800 cursor-pointer border-b border-slate-800 last:border-b-0"
            >
              <div className="font-semibold text-slate-200">
                <span className="text-amber-300 font-mono mr-1.5">[{op.eco}]</span>
                {op.name}
              </div>
              <div className="text-slate-400 font-mono truncate mt-0.5">
                {op.moves.join(' ')}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
