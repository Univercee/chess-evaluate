/**
 * Where a game's move list starts. Imported games normally start from the standard position, but a
 * PGN with a FEN header (or a pasted FEN) starts elsewhere, possibly with Black to move and at a
 * later move number. Everything that numbers moves or tells White's moves from Black's by their
 * index must account for it.
 */
export interface StartInfo {
  /** 1 when Black makes the first move of the list, else 0: add it to an index before checking parity */
  offset: 0 | 1;
  /** Move number of the first move */
  firstMoveNumber: number;
}

export function startInfo(startFen?: string | null): StartInfo {
  const fields = startFen?.split(' ') ?? [];
  return { offset: fields[1] === 'b' ? 1 : 0, firstMoveNumber: Number(fields[5]) || 1 };
}

/** Color of the move at `index` in the list (0-based) */
export const colorAt = (index: number, { offset }: StartInfo): 'w' | 'b' => ((index + offset) % 2 === 0 ? 'w' : 'b');

/** "12." for White's move, "12..." for Black's, of the move at `index` */
export function moveNumberLabel(index: number, start: StartInfo): string {
  const ply = index + start.offset;
  return `${start.firstMoveNumber + Math.floor(ply / 2)}.${ply % 2 === 0 ? '' : '..'}`;
}
