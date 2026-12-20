import { useEffect, useState } from 'react';
import { loadOpeningBook, openingsBySide, type SideOpenings } from './book';

const NONE: SideOpenings = {};

/**
 * A game's opening as each side played it (openingsBySide). Empty without a game (null), until the
 * opening tables have loaded, and when they fail to.
 */
export function useGameOpenings(moves: string[] | null): SideOpenings {
  const [found, setFound] = useState<{ moves: string[]; sides: SideOpenings } | null>(null);
  useEffect(() => {
    if (!moves?.length) return;
    let cancelled = false;
    loadOpeningBook()
      .then((book) => !cancelled && setFound({ moves, sides: openingsBySide(book, moves) }))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [moves]);
  return found && found.moves === moves ? found.sides : NONE;
}
