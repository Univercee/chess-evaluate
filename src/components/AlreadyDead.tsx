import type { Color } from 'chess.js';
import { CSSProperties, useLayoutEffect, useMemo, useRef } from 'react';
import {
  brushSvg,
  CUT_COLOR,
  cutSpray,
  cutSvg,
  drySvg,
  DEAD_CHAR_TIMES,
  DEAD_COLUMNS,
  DEAD_DIM_AT,
  DEAD_DIM_IN_MS,
  DEAD_MS,
  DEAD_OVERSHOOT,
  DEAD_SLICE_TIMING,
  DEAD_SPLIT_AT,
  DEAD_SPLIT_MS,
  DEAD_SPOKEN,
  DEAD_STAMP_MS,
  DEAD_STRIKE_AT,
  DEAD_STRIKE_MS,
  DEAD_TEXT_OUT_AT,
  DEAD_TEXT_OUT_MS,
  NANI_AT,
  NANI_OUT_AT,
  NANI_OUT_MS,
  NANI_PUNCH_MS,
  seedOf,
  WAVE_AT,
  WAVE_DEPTH,
  WAVE_MS,
  WAVE_STEPS,
  WAVES,
  waveSvg,
} from '../fx/dead';
import { boardParts, clipPolygon, displayCell, sliceLine, sliceSegment } from '../fx/slice';
import { sliceSplitKeyframes } from './QuakeBoard';

interface AlreadyDeadProps {
  boardWidth: number;
  /** The move: the stroke runs along its line, start to end */
  from: string;
  to: string;
  flipped: boolean;
  /** Squares of the moved pieces: drawn again over all of it, lit, the stroke under them */
  keep: string[];
  /** Who moved: the other side's king cries out */
  color: Color;
  /** That king's square (from the position; else looked up on the board). Kept with the moved pieces */
  king?: string | null;
}

/**
 * What crosses the board: `cut` (a blade's cut: a white-hot blade, the wound's red and black edges on both
 * halves, drops thrown off, a pressure wave), `dry` (a dry brush's stroke, the cut a red line along its
 * middle) or `ragged` (the first brush: wet ink on a red rim, with a red glow)
 */
const BRUSH = 'cut' as 'cut' | 'dry' | 'ragged';
/** The ink's thickness at its widest, and the picture's height around it (for the drops), in squares */
const THICKNESS = { cut: 0.26, dry: 0.9, ragged: 0.58 }[BRUSH];
const HEIGHT = BRUSH === 'cut' ? 1 : 1.5;
/** The blade's bright core and its glow, in squares */
const BLADE = 0.05;
/** How far behind the rook's center the red line ends as it follows it, in squares */
const TRAIL_GAP = 0.5;
/** How long it follows the rook at most (then it is drawn whole), in ms */
const TRAIL_TRACK_MS = 600;
/** The characters' size, in squares */
const CHAR = 1.02;

const RED = '#ff1f3d';
/** A Japanese gothic face from the system (the site's fonts have no Japanese) */
const JP_FONT = '"Hiragino Kaku Gothic ProN", "Hiragino Sans", "Yu Gothic", YuGothic, Meiryo, "Noto Sans JP", "Noto Sans CJK JP", sans-serif';
const CHAR_STYLE: CSSProperties = {
  color: '#fff',
  opacity: 0,
  textShadow: `0 0 0.08em ${RED}, 0 0 0.28em rgba(255, 31, 61, 0.8), 0 0.05em 0 #7a0010`,
};

/** The cry's size, in squares */
const NANI_SIZE = 0.3;
const NANI_STYLE: CSSProperties = {
  opacity: 0,
  whiteSpace: 'nowrap',
  letterSpacing: '-0.06em',
  color: '#ff2a3d',
  // A dark outline, so it reads over pieces and squares alike, and a red glow
  textShadow:
    '0.045em 0.045em 0 #1a0003, -0.045em 0.045em 0 #1a0003, 0.045em -0.045em 0 #1a0003, -0.045em -0.045em 0 #1a0003, 0 0.09em 0 #1a0003, 0 0 0.4em rgba(255, 31, 61, 0.75)',
};

/** The square of a side's king on the board, if it is there */
function kingSquare(board: Element | null, side: Color): string | null {
  return board?.querySelector(`[data-piece="${side}K"]`)?.closest('[data-square]')?.getAttribute('data-square') ?? null;
}

/** Puts the cry on the opponent's king's square, centered on it, kept on the board */
function placeCry(cry: HTMLElement, square: string | null, flipped: boolean, cell: number) {
  const { col, row } = square ? displayCell(square, flipped) : { col: 4, row: 0 };
  const size = cell * 8;
  const [width, height] = [cry.offsetWidth, cry.offsetHeight];
  const clamp = (value: number, room: number) => Math.max(0, Math.min(size - room, value));
  Object.assign(cry.style, {
    left: `${clamp((col + 0.5) * cell - width / 2, width)}px`,
    top: `${clamp((row + 0.5) * cell - height / 2, height)}px`,
  });
}

/** Slammed in big, then shaking less and less (as the video's punchText) */
function punchKeyframes(cell: number): Keyframe[] {
  const steps = 16;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const ms = (i / steps) * NANI_PUNCH_MS;
    const fall = Math.exp(-ms / 110);
    const dx = 0.06 * cell * fall * Math.sin(ms * 0.08);
    const dy = 0.05 * cell * fall * Math.cos(ms * 0.065);
    const scale = 1 + 0.6 * Math.exp(-ms / 60);
    return { offset: i / steps, opacity: Math.min(1, ms / 50), transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${scale.toFixed(3)})` };
  });
}

/** The board's edges in red and black, the middle clear */
const SHADE: CSSProperties = {
  opacity: 0,
  background: 'radial-gradient(closest-side, transparent 70%, rgba(90, 0, 10, 0.45) 100%), radial-gradient(farthest-corner, transparent 75%, rgba(10, 0, 2, 0.75))',
};

/**
 * Already Dead (a brilliant rook move; timings in src/fx/dead.ts). What plays now is the cut alone; the
 * phrase and the cry below come before it only in the spoken version (DEAD_SPOKEN). Over the darkened
 * board, red at its edges, お前はもう死んでいる is stamped in character by character, two columns right to left as in the
 * manga, as a voice says it (VOICEVOX:青山龍星, the sound deadVoice); it gives way to the opponent's cry,
 * なにっ？！ (VOICEVOX:雀松朱司, nani), slammed in tilted on its king's square; after a beat a blade cuts
 * the board along the move's line (BRUSH: a cut, or one of the brush strokes tried before), throwing off
 * drops, a red flash. The board's red edges, the flash and the wound's edges are cut in two along the line
 * and part with the tiles (QuakeBoard's slice); the cry goes as they part, the wound fades as they close.
 *
 * Transform and opacity only, by Web Animations timed from the showing. The stroke is a still picture,
 * uncovered by a clipping window sliding one way while the picture inside slides back (both transforms).
 */
export function AlreadyDead({ boardWidth, from, to, flipped, keep, color, king: kingAt }: AlreadyDeadProps) {
  const root = useRef<HTMLDivElement>(null);
  // Everything is placed and timed for the board as it was when the effect started: once it is flipped or
  // resized, the rest of the effect is dropped (for good: it isn't replayed if the board is turned back)
  const startedOn = useRef({ boardWidth, flipped, dropped: false });
  if (startedOn.current.boardWidth !== boardWidth || startedOn.current.flipped !== flipped) startedOn.current.dropped = true;
  const { dropped } = startedOn.current;
  const cell = boardWidth / 8;
  const line = sliceLine(from, to, flipped);
  const [a, b] = sliceSegment(line, DEAD_OVERSHOOT);
  const length = Math.hypot(b.x - a.x, b.y - a.y) * cell;
  const height = HEIGHT * cell;
  const picture = useMemo(
    () => `url("data:image/svg+xml,${encodeURIComponent({ cut: cutSvg, dry: drySvg, ragged: brushSvg }[BRUSH](length, height, THICKNESS * cell, seedOf(from + to)))}")`,
    [length, height, cell, from, to]
  );

  useLayoutEffect(() => {
    const el = root.current;
    if (dropped || !el?.animate) return;
    const part = (name: string) => el.querySelector<HTMLElement>(`[data-ad="${name}"]`)!;
    // The board this overlay is drawn over (its squares and pieces)
    const board = (() => {
      let node = el.parentElement;
      while (node && !node.querySelector('[data-square]')) node = node.parentElement;
      return node;
    })();
    // Only the spoken version has to do with the king
    const king = DEAD_SPOKEN ? (kingAt ?? kingSquare(board, color === 'w' ? 'b' : 'w')) : null;
    if (DEAD_SPOKEN) placeCry(part('nani'), king, flipped, cell);
    const all = (name: string) => [...el.querySelectorAll<HTMLElement>(`[data-ad="${name}"]`)];
    const dimMs = DEAD_MS - DEAD_DIM_AT;
    const close = (DEAD_SLICE_TIMING.brightenAt - DEAD_DIM_AT) / dimMs;
    // The spoken version's scene before the cut
    const scene = (): Animation[] => [
      // The phrase pushes in slowly while it stands, then goes as the halves part
      part('phrase').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.04)' }], {
        duration: DEAD_TEXT_OUT_AT - DEAD_CHAR_TIMES[0],
        delay: DEAD_CHAR_TIMES[0],
        fill: 'both',
      }),
      ...[...el.querySelectorAll<HTMLElement>('[data-ad="char"]')].flatMap((char, i) => [
        char.animate(
          [
            { opacity: 0, transform: 'scale(1.8)', easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
            { opacity: 1, transform: 'scale(1)' },
          ],
          { duration: DEAD_STAMP_MS, delay: DEAD_CHAR_TIMES[i], fill: 'both' }
        ),
        char.animate(
          [
            { opacity: 1, transform: 'scale(1)', easing: 'ease-in' },
            { opacity: 0, transform: 'scale(1.12)' },
          ],
          { duration: DEAD_TEXT_OUT_MS, delay: DEAD_TEXT_OUT_AT, fill: 'forwards' }
        ),
      ]),
      // The cry slammed in, shaking, settling; gone as the halves part
      part('nani-text').animate(punchKeyframes(cell), { duration: NANI_PUNCH_MS, delay: NANI_AT, fill: 'both' }),
      part('nani-text').animate(
        [
          { opacity: 1, transform: 'scale(1)', easing: 'ease-in' },
          { opacity: 0, transform: 'scale(1.12)' },
        ],
        { duration: NANI_OUT_MS, delay: NANI_OUT_AT, fill: 'forwards' }
      ),
    ];
    const animations: Animation[] = [
      // The board's two sides (the red at its edges and the flash on them) part with the tiles
      ...all('half').map((half) =>
        half.animate(sliceSplitKeyframes(line, Number(half.dataset.side) as 1 | -1, cell), { duration: DEAD_SPLIT_MS, delay: DEAD_SPLIT_AT, fill: 'both' })
      ),
      // The red at the board's edges, with the tiles' darkening
      ...all('shade').map((shade) =>
        shade.animate(
          [
            { opacity: 0, easing: 'ease-out' },
            { offset: DEAD_DIM_IN_MS / dimMs, opacity: 1 },
            { offset: close, opacity: 1, easing: 'ease-in-out' },
            { opacity: 0 },
          ],
          { duration: dimMs, delay: DEAD_DIM_AT, fill: 'both' }
        )
      ),
      ...(DEAD_SPOKEN ? scene() : []),
      // The brush: the window uncovers the still stroke from the start of the move to past its end
      ...(['window', 'ink'] as const).flatMap((name, i) =>
        all(name).map((node) => node.animate([{ transform: `translateX(${i ? 100 : -100}%)` }, { transform: 'translateX(0%)' }], {
          duration: DEAD_STRIKE_MS,
          delay: DEAD_STRIKE_AT,
          easing: 'cubic-bezier(0.5, 0, 0.2, 1)',
          fill: 'both',
        }))
      ),
      // The blade: as fast, over it all, then gone as the halves part
      ...(['blade-window', 'blade-ink'] as const).flatMap((name, i) =>
        all(name).map((node) => node.animate([{ transform: `translateX(${i ? 100 : -100}%)` }, { transform: 'translateX(0%)' }], {
          duration: DEAD_STRIKE_MS,
          delay: DEAD_STRIKE_AT,
          easing: 'cubic-bezier(0.5, 0, 0.2, 1)',
          fill: 'both',
        }))
      ),
      ...all('blade').map((blade) =>
        blade.animate([{ opacity: 1, transform: `${blade.style.transform} scaleY(1)` }, { opacity: 0, transform: `${blade.style.transform} scaleY(0.3)` }], {
          duration: 220,
          delay: DEAD_SPLIT_AT,
          easing: 'ease-in',
          fill: 'forwards',
        })
      ),
      // The pressure of the cut: two bowed fronts running off it to each side, the second weaker
      ...all('wave').map((wave) => {
        const side = Number(wave.dataset.side);
        const { delay, opacity, reach } = WAVES[Number(wave.dataset.wave)];
        const at = (way: number, depth: number) => `translateY(${(side * way * reach * cell).toFixed(1)}px) scaleY(${side * depth})`;
        return wave.animate(
          WAVE_STEPS.map((step) => ({ offset: step.offset, opacity: opacity * step.opacity, transform: at(step.way, step.depth) })),
          { duration: WAVE_MS, delay: WAVE_AT + delay, fill: 'both' }
        );
      }),
      // Drops thrown off the cut as the blade passes their place
      ...all('drop').map((drop, i) => {
        const { t, ms } = spray[i];
        const base = drop.dataset.base!;
        const reach = Number(drop.dataset.reach);
        return drop.animate(
          [
            { opacity: 0, transform: `${base} translateX(0px) scale(0.3, 0.6)` },
            { offset: 0.04, opacity: 1, transform: `${base} translateX(${(reach * 0.05).toFixed(1)}px) scale(0.5, 0.7)` },
            { offset: 0.25, opacity: 1, transform: `${base} translateX(${(reach * 0.55).toFixed(1)}px) scale(1.3, 1)` },
            { opacity: 0, transform: `${base} translateX(${reach.toFixed(1)}px) scale(0.6, 0.8)` },
          ],
          { duration: ms, delay: DEAD_STRIKE_AT + t * DEAD_STRIKE_MS, easing: 'cubic-bezier(0.15, 0.6, 0.35, 1)', fill: 'both' }
        );
      }),
      // The ink (and the red line under it) stays on the cut while the halves are apart, and fades as they close
      ...all('stroke').concat(all('trail')).map((stroke) => stroke.animate(
        [
          { opacity: 1 },
          { offset: (DEAD_SLICE_TIMING.brightenAt - DEAD_STRIKE_AT) / (DEAD_MS - DEAD_STRIKE_AT), opacity: 1, easing: 'ease-in' },
          { opacity: 0 },
        ],
        { duration: DEAD_MS - DEAD_STRIKE_AT, delay: DEAD_STRIKE_AT, fill: 'both' }
      )),
      // A red flash as the brush lands
      ...all('flash').map((flash) =>
        flash.animate(
          [
            { opacity: 0, easing: 'ease-out' },
            { offset: 0.25, opacity: 0.32, easing: 'ease-in' },
            { opacity: 0 },
          ],
          { duration: DEAD_SPLIT_AT + 260 - DEAD_STRIKE_AT - DEAD_STRIKE_MS / 2, delay: DEAD_STRIKE_AT + DEAD_STRIKE_MS / 2, fill: 'both' }
        )
      ),
    ];

    // The moved pieces (and the spoken version's king) over all of it, lit: copies of the board's own
    // (landed by then), from the darkening to the end
    const copies: HTMLElement[] = [];
    const lift = setTimeout(() => {
      // The opponent's king too (in keep when the position is known): it hears it all
      for (const square of king && !keep.includes(king) ? [...keep, king] : keep) {
        const piece = board?.querySelector<HTMLElement>(`[data-square="${square}"] [data-piece]`);
        if (!piece) continue;
        const { col, row } = displayCell(square, flipped);
        const copy = document.createElement('div');
        copy.dataset.ad = 'piece';
        // Its own stacking context: react-chessboard's piece carries a z-index, the cry stays above it
        Object.assign(copy.style, { position: 'absolute', zIndex: '0', left: `${col * cell}px`, top: `${row * cell}px`, width: `${cell}px`, height: `${cell}px` });
        const image = piece.cloneNode(true) as HTMLElement;
        Object.assign(image.style, { transform: 'none', transition: 'none', opacity: '1' });
        copy.append(image);
        el.append(copy);
        copies.push(copy);
      }
    }, DEAD_DIM_AT);
    const drop = setTimeout(() => copies.forEach((copy) => copy.remove()), DEAD_MS);
    // The red line follows the rook as the board slides it (its own transition, started a few frames
    // after this): each frame, while the rook is still on its start square, the line's tip is put just
    // behind it, by a window moving along with it over the line, which slides back inside it (transforms)
    const windows = all('trail-window');
    const lines = all('trail-line');
    const follow = (reached: number) => {
      const shift = Math.min(trailFrom, Math.max(0, reached));
      windows.forEach((node) => (node.style.transform = `translateX(${(shift - trailFrom).toFixed(1)}px)`));
      lines.forEach((node) => (node.style.transform = `translateX(${(trailFrom - shift).toFixed(1)}px)`));
    };
    const started = performance.now();
    let frame = 0;
    const track = () => {
      const rook = board?.querySelector<HTMLElement>(`[data-square="${from}"] [data-piece]`);
      if (!rook || performance.now() - started > TRAIL_TRACK_MS) return follow(trailFrom);
      const box = rook.getBoundingClientRect();
      const origin = el.getBoundingClientRect();
      const x = (box.left + box.width / 2 - origin.left) / cell - (start.col + 0.5);
      const y = (box.top + box.height / 2 - origin.top) / cell - (start.row + 0.5);
      follow(((x * (end.col - start.col) + y * (end.row - start.row)) / distance) * cell);
      frame = requestAnimationFrame(track);
    };
    track();
    return () => {
      clearTimeout(lift);
      clearTimeout(drop);
      cancelAnimationFrame(frame);
      copies.forEach((copy) => copy.remove());
      animations.forEach((animation) => animation.cancel());
    };
  }, [dropped]);

  // The move's own stretch of the cut: from the start square's center to just behind the rook
  const start = displayCell(from, flipped);
  const end = displayCell(to, flipped);
  const distance = Math.hypot(end.col - start.col, end.row - start.row);
  const trailFrom = distance * cell;
  const trailLength = Math.max(0, trailFrom - TRAIL_GAP * cell);
  const trailWidth = Math.max(2.5, THICKNESS * cell * 0.07);
  const trail = (
    <div
      data-ad="trail"
      className="absolute"
      style={{
        left: (start.col + 0.5) * cell,
        top: (start.row + 0.5) * cell - trailWidth / 2,
        width: trailLength,
        height: trailWidth,
        transformOrigin: '0 50%',
        transform: `rotate(${Math.atan2(line.along.y, line.along.x)}rad)`,
      }}
    >
      <div data-ad="trail-window" className="absolute inset-0 overflow-hidden" style={{ transform: `translateX(${-trailFrom}px)` }}>
        <div
          data-ad="trail-line"
          className="absolute inset-0"
          style={{ transform: `translateX(${trailFrom}px)`, background: `linear-gradient(${CUT_COLOR} 15%, #ff7a86 50%, ${CUT_COLOR} 85%)`, boxShadow: `0 0 ${(trailWidth * 2).toFixed(1)}px ${RED}` }}
        />
      </div>
    </div>
  );
  const strip: CSSProperties = {
    left: a.x * cell,
    top: a.y * cell - height / 2,
    width: length,
    height,
    transformOrigin: '0 50%',
    transform: `rotate(${Math.atan2(line.along.y, line.along.x)}rad)`,
  };
  // The cut's blade, and the drops it throws off (each placed on the cut, turned its way)
  const angle = Math.atan2(line.along.y, line.along.x);
  const spray = useMemo(() => (BRUSH === 'cut' ? cutSpray(seedOf(to + from)) : []), [from, to]);
  const blade = `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${length.toFixed(1)}" height="${height.toFixed(1)}">` +
      `<ellipse cx="${(length / 2).toFixed(1)}" cy="${(height / 2).toFixed(1)}" rx="${(length / 2).toFixed(1)}" ry="${(BLADE * 3 * cell).toFixed(1)}" fill="${CUT_COLOR}" opacity="0.35"/>` +
      `<ellipse cx="${(length / 2).toFixed(1)}" cy="${(height / 2).toFixed(1)}" rx="${(length / 2).toFixed(1)}" ry="${(BLADE * cell).toFixed(1)}" fill="#fff"/></svg>`
  )}")`;
  const wave = useMemo(() => `url("data:image/svg+xml,${encodeURIComponent(waveSvg(length, WAVE_DEPTH * cell))}")`, [length, cell]);
  const drops = spray.map(({ t, side, angle: turn, distance: away, length: long, width }) => {
    const x = (a.x + (b.x - a.x) * t) * cell;
    const y = (a.y + (b.y - a.y) * t) * cell;
    // Off the cut to its side, turned toward the blade's way
    const out = Math.atan2(line.normal.y * side, line.normal.x * side);
    const toward = Math.atan2(Math.sin(angle - out), Math.cos(angle - out)) > 0 ? 1 : -1;
    const heading = out + toward * turn;
    return {
      base: `translate(${(x - (long * cell) / 2).toFixed(1)}px, ${(y - (width * cell) / 2).toFixed(1)}px) rotate(${heading.toFixed(3)}rad)`,
      reach: away * cell,
      long: long * cell,
      wide: width * cell,
    };
  });
  // The ragged brush has a soft red glow under the ink, across the strip
  const glow = `linear-gradient(transparent 22%, ${RED}30 38%, ${RED}66 50%, ${RED}30 62%, transparent 78%)`;
  // Drawn into both halves of the board, so the stroke is cut along its middle and parts with them
  const stroke = (
    <div data-ad="stroke" className="absolute" style={strip}>
      <div data-ad="window" className="absolute inset-0 overflow-hidden">
        <div data-ad="ink" className="absolute inset-0" style={{ background: BRUSH === 'ragged' ? `${picture} no-repeat center / 100% 100%, ${glow}` : `${picture} no-repeat center / 100% 100%` }} />
      </div>
    </div>
  );

  if (dropped) return null;
  return (
    <div ref={root} className="absolute inset-0 z-[9] pointer-events-none" aria-hidden>
      {/* The board's two sides of the cut, each with its share of the red edges, parting as the tiles do */}
      {boardParts(line).map(({ side, polygon }) => (
        <div key={side} data-ad="half" data-side={side} className="absolute inset-0" style={{ clipPath: polygon && clipPolygon(polygon) }}>
          <div data-ad="shade" className="absolute inset-0" style={SHADE} />
          <div data-ad="flash" className="absolute inset-0" style={{ opacity: 0, background: RED }} />
          {trail}
          {stroke}
        </div>
      ))}
      {BRUSH === 'cut' && (
        <>
          {/* Kept on the board: near its edge the wave would run off it */}
          <div className="absolute inset-0 overflow-hidden">
            {WAVES.flatMap((_, i) =>
              ([1, -1] as const).map((side) => (
                <div key={`${i}${side}`} className="absolute" style={{ ...strip, height: WAVE_DEPTH * cell, top: a.y * cell, transformOrigin: '0 0' }}>
                  <div
                    data-ad="wave"
                    data-side={side}
                    data-wave={i}
                    className="absolute inset-0"
                    style={{ opacity: 0, transformOrigin: '50% 0', background: `${wave} no-repeat center / 100% 100%` }}
                  />
                </div>
              ))
            )}
          </div>
          {drops.map(({ base, reach, long, wide }, i) => (
            <div
              key={i}
              data-ad="drop"
              data-base={base}
              data-reach={reach}
              className="absolute left-0 top-0"
              style={{ width: long, height: wide, borderRadius: wide, background: spray[i].color, opacity: 0, transformOrigin: '50% 50%' }}
            />
          ))}
          <div data-ad="blade" className="absolute" style={strip}>
            <div data-ad="blade-window" className="absolute inset-0 overflow-hidden">
              <div data-ad="blade-ink" className="absolute inset-0" style={{ background: `${blade} no-repeat center / 100% 100%` }} />
            </div>
          </div>
        </>
      )}
      {DEAD_SPOKEN && (
        <>
          <div
            data-ad="phrase"
            lang="ja"
            className="absolute inset-0 z-[1] flex flex-row-reverse items-center justify-center"
            style={{ gap: cell * 0.18, font: `700 ${(CHAR * cell * 0.86).toFixed(1)}px/1.08 ${JP_FONT}` }}
          >
            {DEAD_COLUMNS.map((column) => (
              <div key={column} className="flex flex-col items-center">
                {[...column].map((char, i) => (
                  <span key={i} data-ad="char" className="block" style={CHAR_STYLE}>
                    {char}
                  </span>
                ))}
              </div>
            ))}
          </div>
          {/* The opponent's cry, on its king's square (placed when mounted: placeCry), over the lifted pieces */}
          <div data-ad="nani" lang="ja" className="absolute z-[1]" style={{ font: `900 ${(NANI_SIZE * cell).toFixed(1)}px/1 ${JP_FONT}`, transform: 'rotate(-8deg)' }}>
            <div data-ad="nani-text" style={NANI_STYLE}>
              なにっ？！
            </div>
          </div>
        </>
      )}
    </div>
  );
}
