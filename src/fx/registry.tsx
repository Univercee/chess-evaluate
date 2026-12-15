import { BlunderCube } from '../components/BlunderCube';
import { IaidoSlash } from '../components/IaidoSlash';
import { KnightImpact } from '../components/KnightImpact';
import { MoveBadge, MoveBadgeIntro } from '../components/BoardMoveBadge';
import { MOVE_CLASS_META } from '../components/MoveClassBadge';
import { EFFECT_META, PACKS } from './packs';
import { movedPieceSquares } from './slice';
import type { FxEffect } from './types';

export { PACKS };

/**
 * Every move effect with its drawing: its description and weight from packs.ts plus its layers
 * (square styles, tiles, overlay). To add an animation: describe it in packs.ts, draw it here, and
 * apply it from a pack's rules by class, piece or action. The boards that show effects (App, the
 * home page) don't change.
 */
export const EFFECTS: Record<string, FxEffect> = {
  tint: {
    ...EFFECT_META.tint,
    // Both squares of the move in the class color (KingBadges' result overlay covers the kings' squares)
    squareStyles: ({ moveClass, from, to }) => {
      if (!moveClass) return {};
      const background = `${MOVE_CLASS_META[moveClass].color}80`;
      return { [from]: { background }, [to]: { background } };
    },
  },
  badge: {
    ...EFFECT_META.badge,
    overlay: ({ moveClass, to, boardWidth, flipped }, { animate }) =>
      moveClass && <MoveBadge square={to} moveClass={moveClass} boardWidth={boardWidth} flipped={flipped} animated={animate} />,
  },
  'badge-intro': {
    ...EFFECT_META['badge-intro'],
    overlay: ({ moveClass, to, boardWidth, flipped }) =>
      moveClass && <MoveBadgeIntro square={to} moveClass={moveClass} boardWidth={boardWidth} flipped={flipped} />,
  },
  quake: {
    ...EFFECT_META.quake,
    tiles: ({ to, moveClass }) => ({ kind: 'quake', origin: to, color: MOVE_CLASS_META[moveClass ?? 'brilliant'].color }),
  },
  // Only move: a single decisive stroke cuts the board along the move's line
  iaido: {
    ...EFFECT_META.iaido,
    tiles: ({ from, to, flipped, actions }) => ({ kind: 'slice', from, to, flipped, keep: movedPieceSquares(to, actions.includes('castle')) }),
    overlay: ({ from, to, flipped, boardWidth, moveClass, actions }) => (
      <IaidoSlash
        boardWidth={boardWidth}
        from={from}
        to={to}
        flipped={flipped}
        color={MOVE_CLASS_META[moveClass ?? 'only'].color}
        keep={movedPieceSquares(to, actions.includes('castle'))}
      />
    ),
  },
  barrier: {
    ...EFFECT_META.barrier,
    overlay: ({ boardWidth }) => <BlunderCube size={boardWidth} />,
  },
  // A brilliant knight move, before it is played: the knight's eye, an impact frame, a shockwave, the dash
  impact: {
    ...EFFECT_META.impact,
    tiles: ({ from, to, flipped }) => ({ kind: 'impact', from, to, flipped }),
    overlay: ({ from, to, boardWidth, flipped }) => <KnightImpact from={from} to={to} boardWidth={boardWidth} flipped={flipped} />,
  },
};
