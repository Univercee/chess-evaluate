import { CSSProperties, ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { BOARD_ANIMATION_MS } from '../components/boardConfig';
import type { TileFx } from '../components/QuakeBoard';
import { CLASS_CUE_MS, classCue, END_GAP_MS } from '../sound/cues';
import { play, stopSounds } from '../sound/engine';
import { DEFAULT_PACK, FxSettings, useFxSettings, usePrefersReducedMotion } from './prefs';
import { EFFECTS, PACKS } from './registry';
import { resolveEffects } from './resolve';
import type { FxEffect, MoveFxContext } from './types';

/** A special move's sound comes just after the knock of the piece */
const CLASS_AFTER_MOVE_MS = 40;
/** Animations start a frame or two late on slow phones: don't cut their ends off */
const TILES_SLACK_MS = 60;

export interface MoveFx {
  /** For react-chessboard's customSquareStyles */
  squareStyles: Record<string, CSSProperties>;
  /** For QuakeContext (the tiles), while a tile animation runs */
  tiles: TileFx | null;
  /** A prelude or a tile animation runs or is about to (from the move, before the piece lands): arrows hide */
  tilesBusy: boolean;
  /** How long the move's prelude is (ms; 0: none): the move's sound and every other effect wait for it */
  leadMs: number;
  /** The prelude runs: the board shows the position before the move, which it plays when this ends */
  leading: boolean;
  /** Drawn over the board (in its relatively positioned box); remounted for every showing */
  overlay: ReactNode;
  /** When the longest effect is over (ms after the move) */
  durationMs: number;
  /** When everything of the move is over, heard or seen (ms after it); 0: nothing to wait for */
  settleMs: number;
  /** False while the end of the game should wait for the move's effects and sounds */
  settled: boolean;
}

/**
 * The effects of the move shown on a board, by the user's pack and settings (see resolve.ts):
 * square styles, the tiles' animation and the overlay. `ctx` null: no move (start position, a variation).
 * `sound`: the effects are heard too (the screen is shown and its sound is on). `override` replaces
 * the user's settings (the animations page shows every effect whatever they chose; reduced motion
 * still applies).
 */
export function useMoveFx(ctx: MoveFxContext | null, sound = false, override?: Partial<FxSettings>): MoveFx {
  const settings = { ...useFxSettings(), ...override };
  const reducedMotion = usePrefersReducedMotion();
  const pack = PACKS[settings.pack] ?? PACKS[DEFAULT_PACK];
  // With the timings of this move, for effects that have them
  const resolved = ctx
    ? resolveEffects(pack, ctx, { ...settings, reducedMotion }, EFFECTS).map((effect) => (effect.timing ? { ...effect, ...effect.timing(ctx) } : effect))
    : [];
  // The icons' own animation stays at level "off" too: that turns off the board's effects
  const animate = !reducedMotion;
  const runKey = ctx?.runKey ?? null;

  // A prelude plays only if it applied when the move was first shown: a class arriving later (the
  // review ends) doesn't take the move back to play it before
  const wantedLead = Math.max(0, ...resolved.map((effect) => effect.leadMs ?? 0));
  // Each showing is numbered: a runKey can come back (the home page's game steps back to a move and
  // forward again), and what was over for the last showing (the prelude, the effects) isn't for this one
  const start = useRef<{ key: string | null; lead: number; showing: number }>({ key: null, lead: 0, showing: 0 });
  if (start.current.key !== runKey) start.current = { key: runKey, lead: wantedLead, showing: start.current.showing + 1 };
  const showing = start.current.showing;
  const leadMs = Math.min(start.current.lead, wantedLead);
  const effects = leadMs > 0 ? resolved : resolved.filter((effect) => !effect.leadMs);
  const [leadDone, setLeadDone] = useState(0);
  const leading = leadMs > 0 && leadDone !== showing;
  useEffect(() => {
    if (!leading) return;
    const timer = setTimeout(() => setLeadDone(showing), leadMs);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showing, leading]);
  /** When an effect's own timeline starts: the prelude at the showing, the others after it */
  const offset = (effect: FxEffect) => (effect.leadMs ? 0 : leadMs);

  // A tile animation starts when the piece has landed (promoting 64 tiles to layers during its slide
  // made the slide stutter), runs for its duration, then the tiles go quiet (and arrows return); a
  // prelude's, at the showing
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
      // A prelude's own tile animation starts with the showing (it is timed from there)
      setTimeout(() => setTiles({ id: Date.now(), ...spec } as TileFx), tileEffect.leadMs ? 0 : leadMs + BOARD_ANIMATION_MS),
      setTimeout(() => {
        setTiles(null);
        setDoneKey(tileKey);
      }, offset(tileEffect) + (tileEffect.durationMs ?? 0) + TILES_SLACK_MS),
    ];
    return () => timers.forEach(clearTimeout);
    // Restart only for a new showing or another tile effect, not on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tileKey]);

  // Sounds, once per showing (the class may arrive later, with the review), ended with it. Two kinds,
  // apart: the class's own, whatever the animations, and the animations', with those that really play
  const heard = useRef(sound);
  heard.current = sound;
  const cue = ctx && classCue(ctx.moveClass, ctx.intensity);
  useEffect(() => {
    if (!cue || !heard.current) return;
    play(cue, { delayMs: leadMs + BOARD_ANIMATION_MS + CLASS_AFTER_MOVE_MS, group: 'class' });
    return () => stopSounds('class');
  }, [cue, ctx?.runKey]);
  const sounds = effects.flatMap((effect) => (effect.sounds ?? []).map(({ cue, atMs }) => ({ cue, atMs: atMs + offset(effect) })));
  const soundKey = ctx && sounds.length > 0 ? `${ctx.runKey}|${sounds.map((s) => s.cue).join(' ')}` : null;
  useEffect(() => {
    if (!soundKey || !heard.current) return;
    for (const { cue, atMs } of sounds) play(cue, { delayMs: atMs, group: 'animation' });
    return () => stopSounds('animation');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soundKey]);
  // Sound turned off, or the screen left
  useEffect(() => {
    if (!sound) return;
    return () => {
      stopSounds('class');
      stopSounds('animation');
    };
  }, [sound]);

  // The end of the game comes after the move's own effects and sounds. A move shown without any (or
  // before its review) is settled at once, and stays so if they come later
  const durationMs = Math.max(0, ...effects.map((effect) => (effect.durationMs ?? 0) + offset(effect)));
  const heardMs = cue && sound ? leadMs + BOARD_ANIMATION_MS + CLASS_AFTER_MOVE_MS + (CLASS_CUE_MS[cue] ?? 0) : 0;
  const busyMs = Math.max(durationMs, heardMs);
  const settleMs = busyMs > 0 ? busyMs + END_GAP_MS : 0;
  const [settledShowing, setSettledShowing] = useState(0);
  const settled = settleMs === 0 || settledShowing === showing;
  useEffect(() => {
    if (settled) {
      setSettledShowing(showing);
      return;
    }
    const timer = setTimeout(() => setSettledShowing(showing), settleMs);
    return () => clearTimeout(timer);
    // Timed from the showing: a change of settings meanwhile doesn't start it over
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showing]);

  // Kept stable between renders of the same move, so the board doesn't repaint its squares
  const effectIds = effects.map((effect) => effect.id).join(' ');
  const squareStyles = useMemo(() => {
    const styles: Record<string, CSSProperties> = {};
    // The move is marked once it is played, after its prelude
    if (ctx && !leading) for (const effect of effects) Object.assign(styles, effect.squareStyles?.(ctx));
    return styles;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectIds, ctx?.runKey, ctx?.from, ctx?.to, ctx?.moveClass, leading]);

  // The prelude's layers from the showing; the others mount when the move is played, so their own
  // timings (from the piece's slide) hold
  const overlay = ctx ? (
    <div key={ctx.runKey} className="contents">
      {effects.map(
        (effect) =>
          effect.overlay &&
          (!leading || effect.leadMs) && (
            <div key={effect.id} className="contents">
              {effect.overlay(ctx, { animate })}
            </div>
          )
      )}
    </div>
  ) : null;

  const tilesBusy = leading || (tileKey !== null && doneKey !== tileKey);
  return { squareStyles, tiles, tilesBusy, leadMs, leading, overlay, durationMs, settleMs, settled };
}
