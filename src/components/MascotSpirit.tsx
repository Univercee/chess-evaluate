import { useEffect, useRef } from 'react';
import type { MascotFrame } from '../review/mascot';
import { t, useLanguage } from '../i18n';
import { useMotion } from '../motion';
import { SpiritPlayer } from '../mascot/SpiritPlayer';
import type { PokeKind } from '../mascot/spiritModel';


/**
 * The review's mascot, the ink spirit, drawn live (src/mascot/): his emotion follows the shown move's
 * reaction (`frame`, one of his emotions, kept as data-frame), his eyes follow the pointer, a close pointer
 * irritates him and a poke makes him angry (`onPoke` is told what it did: anger, rage, or in despair only a wobble of his puddle). The layout gives him `slot` pixels, about his body at rest;
 * the canvas (`size`) is larger, centered on it and spilling over what is around it, as his fur, the
 * jolts of a strong emotion and his eyes' trails reach far past the body. It lets the pointer through.
 * `glow`: the radii (across, down) of a faint warm glow of his eyes behind him, an ellipse spilling over
 * the page too, fading out by its edge (kept clear of the sticky header, which would cut it straight), with
 * him a quarter of the way along its left semi-major axis (from the middle).
 */
/** `cue`: changes with each new reaction (the shown move), so the same strong emotion twice in a row
 *  plays its burst again */
export function MascotSpirit({ frame, cue, size = 112, slot = size, glow, onPoke, className = '' }: { frame: MascotFrame; cue?: number; size?: number; slot?: number; glow?: [number, number]; onPoke?: (kind: PokeKind) => void; className?: string }) {
  useLanguage();
  const { reduced } = useMotion();
  const box = useRef<HTMLDivElement>(null);
  const player = useRef<SpiritPlayer | null>(null);
  // The latest handler, read at each poke (the player is made once)
  const pokeHandler = useRef(onPoke);
  pokeHandler.current = onPoke;

  useEffect(() => {
    const p = new SpiritPlayer(box.current!, size, reduced);
    player.current = p;
    p.onPoke = (kind) => pokeHandler.current?.(kind);
    p.setEmotion(frame);
    return () => {
      p.destroy();
      player.current = null;
    };
    // created once (at its first size); the frame and the motion setting are passed on by the effects below
  }, []);

  const lastCue = useRef(cue);
  useEffect(() => {
    const again = cue !== lastCue.current;
    lastCue.current = cue;
    player.current?.setEmotion(frame, again);
  }, [frame, cue]);

  useEffect(() => {
    player.current?.setReduced(reduced);
  }, [reduced]);

  const spill = (slot - size) / 2;
  return (
    <div
      role="img"
      aria-label={t('mascot.name')}
      data-frame={frame}
      style={{ width: slot, height: slot }}
      className={`relative shrink-0 touch-manipulation select-none ${className}`}
    >
      {glow && <EllipseGlow slot={slot} rx={glow[0]} ry={glow[1]} />}
      <div ref={box} aria-hidden style={{ width: size, height: size, left: spill, top: spill }} className="pointer-events-none absolute" />
    </div>
  );
}

/**
 * The glow: an ellipse fading out by its edge, his middle (the slot's) a quarter of the way along its left
 * semi-major axis
 */
function EllipseGlow({ slot, rx, ry }: { slot: number; rx: number; ry: number }) {
  return (
    <div
      aria-hidden
      style={{
        width: rx * 2,
        height: ry * 2,
        left: slot / 2 - (rx * 3) / 4,
        top: slot / 2 - ry,
        backgroundImage: 'radial-gradient(closest-side, rgb(255 72 40 / 0.12), rgb(255 72 40 / 0.05) 55%, transparent)',
      }}
      className="pointer-events-none absolute"
    />
  );
}
