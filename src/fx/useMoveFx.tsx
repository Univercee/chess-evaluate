import { CSSProperties, ReactNode, useEffect, useMemo, useState } from 'react';
import { BOARD_ANIMATION_MS } from '../components/boardConfig';
import type { TileFx } from '../components/QuakeBoard';
import { DEFAULT_PACK, useFxSettings, usePrefersReducedMotion } from './prefs';
import { EFFECTS, PACKS } from './registry';
import { resolveEffects } from './resolve';
import type { MoveFxContext } from './types';

/** Animations start a frame or two late on slow phones: don't cut their ends off */
const TILES_SLACK_MS = 60;

export interface MoveFx {
  /** For react-chessboard's customSquareStyles */
  squareStyles: Record<string, CSSProperties>;
  /** For QuakeContext (the tiles), while a tile animation runs */
  tiles: TileFx | null;
  /** A tile animation runs or is about to (from the move, before the piece lands): arrows hide */
  tilesBusy: boolean;
  /** Drawn over the board (in its relatively positioned box); remounted for every showing */
  overlay: ReactNode;
  /** When the longest effect is over (ms after the move) */
  durationMs: number;
}

/**
 * The effects of the move shown on a board, by the user's pack and settings (see resolve.ts):
 * square styles, the tiles' animation and the overlay. `ctx` null: no move (start position, a variation).
 */
export function useMoveFx(ctx: MoveFxContext | null): MoveFx {
  const settings = useFxSettings();
  const reducedMotion = usePrefersReducedMotion();
  const pack = PACKS[settings.pack] ?? PACKS[DEFAULT_PACK];
  const effects = ctx ? resolveEffects(pack, ctx, { ...settings, reducedMotion }, EFFECTS) : [];
  const animate = settings.level !== 'off' && !reducedMotion;

  // A tile animation starts when the piece has landed (promoting 64 tiles to layers during its slide
  // made the slide stutter), runs for its duration, then the tiles go quiet (and arrows return)
  const tileEffect = effects.find((effect) => effect.tiles);
  const tileKey = ctx && tileEffect ? `${ctx.runKey}|${tileEffect.id}` : null;
  const [tiles, setTiles] = useState<TileFx | null>(null);
  const [doneKey, setDoneKey] = useState<string | null>(null);
  useEffect(() => {
    setTiles(null);
    setDoneKey(null);
    if (!ctx || !tileEffect?.tiles) return;
    const spec = tileEffect.tiles(ctx);
    const timers = [
      setTimeout(() => setTiles({ id: Date.now(), ...spec } as TileFx), BOARD_ANIMATION_MS),
      setTimeout(() => {
        setTiles(null);
        setDoneKey(tileKey);
      }, (tileEffect.durationMs ?? 0) + TILES_SLACK_MS),
    ];
    return () => timers.forEach(clearTimeout);
    // Restart only for a new showing or another tile effect, not on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tileKey]);

  // Kept stable between renders of the same move, so the board doesn't repaint its squares
  const effectIds = effects.map((effect) => effect.id).join(' ');
  const squareStyles = useMemo(() => {
    const styles: Record<string, CSSProperties> = {};
    if (ctx) for (const effect of effects) Object.assign(styles, effect.squareStyles?.(ctx));
    return styles;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectIds, ctx?.runKey, ctx?.from, ctx?.to, ctx?.moveClass]);

  const overlay = ctx ? (
    <div key={ctx.runKey} className="contents">
      {effects.map((effect) => effect.overlay && <div key={effect.id} className="contents">{effect.overlay(ctx, { animate })}</div>)}
    </div>
  ) : null;

  return { squareStyles, tiles, tilesBusy: tileKey !== null && doneKey !== tileKey, overlay, durationMs: Math.max(0, ...effects.map((effect) => effect.durationMs ?? 0)) };
}
