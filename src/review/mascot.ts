import type { TranslationKey } from '../i18n';
import { winPercent, type MoveClass } from './classify';
import type { MoveComment } from './comment';
import { colorAt, type StartInfo } from '../startPosition';
import type { GameOutcome } from '../outcome';
import { EMOTION_FAMILIES, type Emotion, type PokeKind } from '../mascot/spiritModel';

/**
 * Shade, the review's mascot: an ink spirit who reacts to each reviewed move with an emotion (a frame)
 * and a short line of his own, above the move's facts (commentText.ts). His character: small, spiteful,
 * a bit of a coward and a megalomaniac, kind at heart (it slips out now and then). He roots against the
 * player (the side at the bottom of the board), not for anyone: he gloats at the player's errors, is
 * annoyed or scared by the player's strong moves, and reacts to the other side's moves as to the
 * player's chances; the lines speak to the player.
 * Pure: which frame and which line, from the review; the spirit drawn for each frame is in src/mascot/.
 */

/** His reaction is one of the spirit's emotions (src/mascot/spiritModel.ts) */
export type MascotFrame = Emotion;

/** What a move's reaction is chosen by: its class, or the mate it gives */
type Occasion = MoveClass | 'checkmate';


/**
 * The player's moves, by the evaluation after the move from the player's side, in six stretches:
 * below −5, −5…−2, −2…0, 0…+2, +2…+5, above +5 (each from its lower end). Far behind, the player's
 * good moves only amuse him; far ahead, they sadden or anger him; a brilliant move enrages him while
 * the other side is ahead, shocks him in a level game and terrifies him when the player is ahead.
 */
const PLAYER_STRETCHES = [-500, -200, 0, 200, 500].map((cp) => winPercent({ type: 'cp', value: cp }));
/** The stretch used while the position isn't evaluated yet: 0…+2 */
const LEVEL_STRETCH = 3;
type Stretches = readonly [MascotFrame, MascotFrame, MascotFrame, MascotFrame, MascotFrame, MascotFrame];
const QUIET: Stretches = ['joy', 'mockery', 'displeasure', 'displeasure', 'irritation', 'sadness'];
const OPPONENT_FRAMES: Record<MoveClass, Stretches> = {
  brilliant: ['rage', 'rage', 'shock', 'shock', 'terror', 'despair'],
  only: ['displeasure', 'displeasure', 'anger', 'anger', 'sadness', 'despair'],
  best: QUIET,
  excellent: QUIET,
  good: QUIET,
  book: QUIET,
  forced: QUIET,
  inaccuracy: ['joy', 'mockery', 'mockery', 'mockery', 'irritation', 'sadness'],
  mistake: ['mockery', 'joy', 'joy', 'joy', 'mockery', 'indifference'],
  miss: ['joy', 'elation', 'joy', 'joy', 'anger', 'anger'],
  // a blunder leaves the player at most about +2 ahead (classify.ts)
  blunder: ['elation', 'elation', 'elation', 'elation', 'elation', 'elation'],
};

/**
 * The other side's moves (the player's opponent), by the same stretches of the evaluation after the move
 * from the player's side. He roots against the player, not for that side: its strikes please him as blows
 * against the player (elation), but enrage or surprise him once the player is clearly ahead anyway (it
 * can find such moves and still not win?); its quiet moves amuse him with the player behind, displease
 * him in a close game, irritate him with the player ahead and sadden him far ahead; its errors are the
 * player's chances (irritation while the player is behind, anger in a close game, disgust once the player
 * is clearly ahead; an inaccuracy angers him with the player ahead).
 */
const OWN_QUIET: Stretches = ['joy', 'mockery', 'displeasure', 'displeasure', 'irritation', 'sadness'];
const FRAMES: Record<MoveClass, Stretches> = {
  brilliant: ['elation', 'elation', 'elation', 'elation', 'rage', 'rage'],
  only: ['mockery', 'mockery', 'joy', 'joy', 'surprise', 'surprise'],
  best: OWN_QUIET,
  excellent: OWN_QUIET,
  good: OWN_QUIET,
  book: OWN_QUIET,
  forced: ['mockery', 'mockery', 'idle', 'idle', 'irritation', 'sadness'],
  inaccuracy: ['mockery', 'mockery', 'irritation', 'irritation', 'anger', 'anger'],
  mistake: ['irritation', 'irritation', 'anger', 'anger', 'disgust', 'despair'],
  miss: ['irritation', 'irritation', 'anger', 'anger', 'anger', 'despair'],
  // a blunder leaves the mover at most about +2 ahead (classify.ts): the player at −2 or better
  blunder: ['shock', 'shock', 'shock', 'shock', 'rage', 'despair'],
};



/** A group of lines: `mascot.<who>.<name>.1…count` (the frequent classes have more) */
const group = (name: string, who = 'player', count = 3): TranslationKey[] =>
  Array.from({ length: count }, (_, n) => `mascot.${who}.${name}.${n + 1}` as TranslationKey);
const P = {
  brilliantBehind: group('brilliant.behind'),
  brilliantLevel: group('brilliant.level'),
  brilliantAhead: group('brilliant.ahead'),
  onlyBehind: group('only.behind'),
  onlyLevel: group('only.level'),
  onlyAhead: group('only.ahead'),
  quietBehind: group('quiet.behind', 'player', 8),
  quietLevel: group('quiet.level', 'player', 8),
  quietAhead: group('quiet.ahead', 'player', 8),
  quietWinning: group('quiet.winning', 'player', 8),
  inaccuracyLevel: group('inaccuracy.level', 'player', 8),
  bookLevel: group('book.level', 'player', 6),
  mistakeLost: group('mistake.lost'),
  mistakeLosing: group('mistake.losing'),
  mistakeAhead: group('mistake.ahead'),
  mistakeWinning: group('mistake.winning'),
  missBehind: group('miss.behind'),
  missAhead: group('miss.ahead'),
  blunder: group('blunder'),
};
/** What he says when poked (the card cycles through them, `pokeLine`): angry, furious at a few pokes in
 *  a row, and only grumbling from his puddle at a single one while in despair (src/mascot/spiritModel.ts) */
export const POKE_LINES = group('angry', 'poke', 6);
export const POKE_RAGE_LINES = group('rage', 'poke', 4);
export const POKE_PUDDLE_LINES = group('puddle', 'poke', 6);

/** The line for the `n`th poke of the card (0-based) */
export function pokeLine(n: number, kind: PokeKind): TranslationKey {
  const lines = kind === 'rage' ? POKE_RAGE_LINES : kind === 'puddle' ? POKE_PUDDLE_LINES : POKE_LINES;
  return lines[n % lines.length];
}

/**
 * In despair he lies spread like a puddle (src/mascot/spiritModel.ts) and stays so: only a middle or a
 * strong emotion gets him up. A weak one, sadness or rest leaves him lying, and he says a line of the
 * puddle instead, by the emotion he would have had and the move (or the game's end).
 */
const WEAK = new Set<Emotion>(Object.values(EMOTION_FAMILIES).map(([weak]) => weak));
export function keepsPuddle(frame: MascotFrame): boolean {
  return WEAK.has(frame) || frame === 'sadness' || frame === 'idle';
}
const puddle = (name: string) => group(name, 'puddle');
const PUDDLE_LINES: Record<string, TranslationKey[]> = Object.fromEntries(
  [
    'player.quiet.mockery', 'player.quiet.displeasure', 'player.quiet.irritation', 'player.quiet.sadness',
    'player.only.displeasure', 'player.only.sadness',
    'player.inaccuracy.mockery', 'player.inaccuracy.irritation', 'player.inaccuracy.sadness',
    'player.mistake.mockery', 'player.mistake.indifference',
    'rival.quiet.mockery', 'rival.quiet.displeasure', 'rival.quiet.irritation', 'rival.quiet.sadness',
    'rival.only.mockery', 'rival.inaccuracy.mockery', 'rival.weak.irritation',
    'end.displeasure', 'end.irritation', 'end.indifference',
  ].map((name) => [name, puddle(name)]),
);
const QUIET_CLASSES = new Set<MoveClass>(['best', 'excellent', 'good', 'book', 'forced']);
/** The puddle's lines for a move of the other side (own) or the player's, of a class, with the emotion it
 *  would have given; none for a combination the tables never make */
function puddleLines(own: boolean, moveClass: MoveClass, frame: MascotFrame): TranslationKey[] | undefined {
  const emotion = frame === 'idle' ? 'displeasure' : frame;
  const kind = QUIET_CLASSES.has(moveClass) ? 'quiet' : moveClass;
  if (!own) return PUDDLE_LINES[`player.${kind}.${emotion}`];
  return PUDDLE_LINES[`rival.${kind}.${emotion}`] ?? PUDDLE_LINES[`rival.weak.${emotion}`];
}

type PlayerLines = readonly [TranslationKey[], TranslationKey[], TranslationKey[], TranslationKey[], TranslationKey[], TranslationKey[]];
const QUIET_LINES: PlayerLines = [P.quietBehind, P.quietBehind, P.quietLevel, P.quietLevel, P.quietAhead, P.quietWinning];
/** The player's lines, by class and the same six stretches as OPPONENT_FRAMES (one array per group, which the rotation counts by) */
const PLAYER_LINES: Record<MoveClass, PlayerLines> = {
  brilliant: [P.brilliantBehind, P.brilliantBehind, P.brilliantLevel, P.brilliantLevel, P.brilliantAhead, P.brilliantAhead],
  only: [P.onlyBehind, P.onlyBehind, P.onlyLevel, P.onlyLevel, P.onlyAhead, P.onlyAhead],
  best: QUIET_LINES,
  excellent: QUIET_LINES,
  good: QUIET_LINES,
  book: [P.quietBehind, P.quietBehind, P.bookLevel, P.bookLevel, P.quietAhead, P.quietWinning],
  forced: QUIET_LINES,
  inaccuracy: [P.quietBehind, P.quietBehind, P.inaccuracyLevel, P.inaccuracyLevel, P.quietAhead, P.quietWinning],
  mistake: [P.mistakeLost, P.mistakeLosing, P.mistakeLosing, P.mistakeLosing, P.mistakeAhead, P.mistakeWinning],
  miss: [P.missBehind, P.missBehind, P.missBehind, P.missBehind, P.missAhead, P.missAhead],
  blunder: [P.blunder, P.blunder, P.blunder, P.blunder, P.blunder, P.blunder],
};

const R = {
  brilliantBehind: group('brilliant.behind', 'rival'),
  brilliantAhead: group('brilliant.ahead', 'rival'),
  onlyBehind: group('only.behind', 'rival'),
  onlyLevel: group('only.level', 'rival'),
  onlyAhead: group('only.ahead', 'rival'),
  quietBehind: group('quiet.behind', 'rival', 8),
  quietLevel: group('quiet.level', 'rival', 8),
  quietAhead: group('quiet.ahead', 'rival', 8),
  bookLevel: group('book.level', 'rival', 6),
  weakBehind: group('weak.behind', 'rival', 7),
  weakLevel: group('weak.level', 'rival', 7),
  weakAhead: group('weak.ahead', 'rival', 7),
  blunderLevel: group('blunder.level', 'rival'),
};
const OWN_QUIET_LINES: PlayerLines = [R.quietBehind, R.quietBehind, R.quietLevel, R.quietLevel, R.quietAhead, R.quietAhead];
const OWN_WEAK_LINES: PlayerLines = [R.weakBehind, R.weakBehind, R.weakLevel, R.weakLevel, R.weakAhead, R.weakAhead];
/** The other side's lines (`mascot.rival.*`), by class and the same six stretches as FRAMES */
const RIVAL_LINES: Record<MoveClass, PlayerLines> = {
  brilliant: [R.brilliantBehind, R.brilliantBehind, R.brilliantBehind, R.brilliantBehind, R.brilliantAhead, R.brilliantAhead],
  only: [R.onlyBehind, R.onlyBehind, R.onlyLevel, R.onlyLevel, R.onlyAhead, R.onlyAhead],
  best: OWN_QUIET_LINES,
  excellent: OWN_QUIET_LINES,
  good: OWN_QUIET_LINES,
  book: [R.quietBehind, R.quietBehind, R.bookLevel, R.bookLevel, R.quietAhead, R.quietAhead],
  forced: OWN_QUIET_LINES,
  inaccuracy: OWN_WEAK_LINES,
  mistake: OWN_WEAK_LINES,
  miss: OWN_WEAK_LINES,
  // never below −2 (see FRAMES)
  blunder: [R.blunderLevel, R.blunderLevel, R.blunderLevel, R.blunderLevel, R.weakAhead, R.weakAhead],
};

/**
 * How the game ended, as he takes it: a mate, a resignation, the clock or an abandoned game, each won or
 * lost by the player, or a draw (a timeout against a side that can't mate is a draw of its own).
 */
type EndKind = 'checkmate' | 'resignation' | 'timeout' | 'abandoned' | 'agreement' | 'repetition' | 'stalemate' | 'insufficient' | 'fiftyMoves' | 'timeoutDraw';
type Decisive = 'checkmate' | 'resignation' | 'timeout' | 'abandoned';
const DECISIVE = new Set<EndKind>(['checkmate', 'resignation', 'timeout', 'abandoned']);
/** Draws by a rule: their final position is scored as a draw, so the evaluation before the last move counts */
const RULE_DRAWS = new Set<EndKind>(['repetition', 'stalemate', 'insufficient', 'fiftyMoves']);
const all = <T,>(x: T): readonly [T, T, T, T, T, T] => [x, x, x, x, x, x];
/** Emotions at the game's end, by the player's result and the same six stretches */
const END_FRAMES: Record<Decisive, { win: Stretches; lose: Stretches }> & Record<Exclude<EndKind, Decisive>, Stretches> = {
  checkmate: { win: all('disgust'), lose: all('elation') },
  resignation: { win: ['shock', 'shock', 'shock', 'anger', 'disgust', 'revulsion'], lose: all('elation') },
  timeout: { win: ['rage', 'rage', 'anger', 'anger', 'rage', 'rage'], lose: ['joy', 'joy', 'joy', 'elation', 'elation', 'elation'] },
  abandoned: { win: ['rage', 'rage', 'anger', 'anger', 'disgust', 'disgust'], lose: ['joy', 'joy', 'joy', 'elation', 'elation', 'elation'] },
  agreement: ['rage', 'anger', 'disgust', 'displeasure', 'joy', 'joy'],
  repetition: ['rage', 'anger', 'disgust', 'displeasure', 'joy', 'joy'],
  stalemate: ['rage', 'anger', 'disgust', 'displeasure', 'joy', 'elation'],
  insufficient: ['irritation', 'irritation', 'indifference', 'indifference', 'joy', 'joy'],
  fiftyMoves: ['rage', 'anger', 'indifference', 'indifference', 'joy', 'joy'],
  timeoutDraw: ['anger', 'irritation', 'indifference', 'indifference', 'joy', 'joy'],
};
const E = Object.fromEntries(
  ['mate.win', 'mate.lose', 'resign.win.behind', 'resign.win.level', 'resign.win.ahead', 'resign.lose.behind', 'resign.lose.ahead',
   'time.win', 'time.lose.behind', 'time.lose.ahead', 'abandon.win.behind', 'abandon.win.level', 'abandon.win.ahead', 'abandon.lose',
   'draw.behind', 'draw.level', 'draw.dull', 'draw.ahead'].map((name) => [name, group(name, 'end')]),
);
type EndLines = readonly [TranslationKey[], TranslationKey[], TranslationKey[], TranslationKey[], TranslationKey[], TranslationKey[]];
const DRAW_LINES: EndLines = [E['draw.behind'], E['draw.behind'], E['draw.level'], E['draw.level'], E['draw.ahead'], E['draw.ahead']];
const DULL_DRAW_LINES: EndLines = [E['draw.behind'], E['draw.behind'], E['draw.dull'], E['draw.dull'], E['draw.ahead'], E['draw.ahead']];
/** The lines at the game's end (`mascot.end.*`), laid out as END_FRAMES */
const END_LINES: Record<Decisive, { win: EndLines; lose: EndLines }> & Record<Exclude<EndKind, Decisive>, EndLines> = {
  checkmate: { win: all(E['mate.win']), lose: all(E['mate.lose']) },
  resignation: {
    win: [E['resign.win.behind'], E['resign.win.behind'], E['resign.win.behind'], E['resign.win.level'], E['resign.win.ahead'], E['resign.win.ahead']],
    lose: [E['resign.lose.behind'], E['resign.lose.behind'], E['resign.lose.behind'], E['resign.lose.behind'], E['resign.lose.ahead'], E['resign.lose.ahead']],
  },
  timeout: {
    win: all(E['time.win']),
    lose: [E['time.lose.behind'], E['time.lose.behind'], E['time.lose.behind'], E['time.lose.ahead'], E['time.lose.ahead'], E['time.lose.ahead']],
  },
  abandoned: {
    win: [E['abandon.win.behind'], E['abandon.win.behind'], E['abandon.win.level'], E['abandon.win.level'], E['abandon.win.ahead'], E['abandon.win.ahead']],
    lose: all(E['abandon.lose']),
  },
  agreement: DRAW_LINES,
  repetition: DRAW_LINES,
  stalemate: DRAW_LINES,
  insufficient: DULL_DRAW_LINES,
  fiftyMoves: DULL_DRAW_LINES,
  timeoutDraw: DULL_DRAW_LINES,
};

export interface MascotReaction {
  frame: MascotFrame;
  /** His line; none for a move not classified yet */
  line?: TranslationKey;
}

export interface MascotInput {
  /** The review's classes and comment facts, per game move */
  classes: (MoveClass | null)[];
  comments: (MoveComment | null)[];
  /** The game's moves (SAN) */
  moves: string[];
  /** Game moves played on the board (0 = the starting position) */
  currentMoveIndex: number;
  /** Whether the game has a review (running or done); without one he only waits for it */
  hasReview: boolean;
  /** Whether the review is still running */
  isRunning: boolean;
  /** Varies the lines from game to game (gameSeed) */
  seed: number;
  /** White's win-% per position (index = ply, 0 = start; null until evaluated), for who is ahead */
  whiteWin: (number | null)[];
  /** The side opposite the player (the board's top), whose moves he takes as blows against the player, and where the game starts, to tell whose move it is */
  side: 'w' | 'b';
  start: StartInfo;
  /** How the game ended (winner and why), when known; shown at its last move */
  outcome?: GameOutcome;
  /** He lies as a puddle (the last reaction shown was despair): a weak emotion, sadness or rest keeps him so */
  puddle?: boolean;
}

const occasionOf = (classes: (MoveClass | null)[], comments: (MoveComment | null)[], i: number): Occasion | null =>
  comments[i]?.checkmate ? 'checkmate' : classes[i];

/**
 * His frame and line for the shown position. The line is the next of the occasion's lines each time it
 * comes up in the game on that side (never the same twice in a row), starting from a place the game's
 * seed picks; a brilliant knight move of the other side and a queen given away by a blunder have lines
 * of their own. Both sides' lines go by the move's class and the evaluation after it (PLAYER_LINES,
 * RIVAL_LINES); a mate keeps its own.
 */
export function mascotReaction(input: MascotInput): MascotReaction {
  const reaction = reactionOf(input);
  if (!input.puddle || !keepsPuddle(reaction.frame)) return reaction;
  return { frame: 'despair', line: puddleLineOf(input, reaction) ?? reaction.line };
}

/** The puddle's line instead of the reaction's: by the move's side and class (or the game's end) and the
 *  emotion it gave; none where there is nothing to say (the start, a move not classified yet) */
function puddleLineOf({ classes, comments, moves, currentMoveIndex, seed, side, start, outcome }: MascotInput, reaction: MascotReaction): TranslationKey | undefined {
  if (currentMoveIndex === 0 || !reaction.line) return undefined;
  const index = currentMoveIndex - 1;
  const occasion = occasionOf(classes, comments, index);
  if (!occasion) return undefined;
  const end = endOf(occasion, currentMoveIndex === moves.length ? outcome : undefined, colorAt(index, start));
  const lines = end ? PUDDLE_LINES[`end.${reaction.frame}`] : puddleLines(colorAt(index, start) === side, occasion as MoveClass, reaction.frame);
  return lines?.[(seed + index) % lines.length];
}

function reactionOf({ classes, comments, moves, currentMoveIndex, hasReview, isRunning, seed, whiteWin, side, start, outcome }: MascotInput): MascotReaction {
  // A pasted position has no moves to review; a game not reviewed yet waits for its review
  if (moves.length === 0) return { frame: 'idle', line: 'mascot.position' };
  if (!hasReview) return { frame: 'idle', line: 'mascot.idle' };
  if (currentMoveIndex === 0) return { frame: 'idle', line: isRunning ? 'mascot.reviewing' : 'mascot.start' };
  const index = currentMoveIndex - 1;
  const occasion = occasionOf(classes, comments, index);
  if (!occasion) return { frame: 'idle' };
  const own = colorAt(index, start) === side;
  // The other side's win-% after move i, null until evaluated
  const hisWin = (i: number): number | null => {
    const white = whiteWin[i + 1];
    return white == null ? null : side === 'w' ? white : 100 - white;
  };
  // The stretch of the evaluation after move i, from the player's side (0…+2 until evaluated)
  const stretchAfter = (i: number): number => {
    const his = hisWin(i);
    return his == null ? LEVEL_STRETCH : PLAYER_STRETCHES.filter((w) => 100 - his >= w).length;
  };

  // The game's last move: how the game ended, when known (a mate on the board always is)
  const end = endOf(occasion, currentMoveIndex === moves.length ? outcome : undefined, colorAt(index, start));
  if (end) {
    const stretch = end.kind === 'checkmate' ? 0 : stretchAfter(RULE_DRAWS.has(end.kind) ? index - 1 : index);
    const playerWon = end.winner != null && end.winner !== side;
    const frames = DECISIVE.has(end.kind) ? END_FRAMES[end.kind as Decisive][playerWon ? 'win' : 'lose'] : END_FRAMES[end.kind as Exclude<EndKind, Decisive>];
    const lines = (DECISIVE.has(end.kind) ? END_LINES[end.kind as Decisive][playerWon ? 'win' : 'lose'] : END_LINES[end.kind as Exclude<EndKind, Decisive>])[stretch];
    return { frame: frames[stretch], line: lines[seed % lines.length] };
  }
  // (a mate always ends the game, so it is handled above)
  const moveClass = occasion as MoveClass;
  const frame: MascotFrame = (own ? FRAMES : OPPONENT_FRAMES)[moveClass][stretchAfter(index)];
  // The move's list of lines; the same array for the same situation, which the rotation counts by
  // (i is always a move of the same side as the shown one)
  const linesOf = (i: number): TranslationKey[] | null => {
    const o = occasionOf(classes, comments, i);
    if (!o) return null;
    if (o === 'checkmate') return null;
    return (own ? RIVAL_LINES : PLAYER_LINES)[o][stretchAfter(i)];
  };

  const allows = comments[index]?.allows?.gain;
  if (moveClass === 'blunder' && allows?.kind === 'material' && allows.piece === 'q') {
    return { frame, line: own ? 'mascot.blunder.queen' : 'mascot.opp.blunder.queen' };
  }
  const lines = linesOf(index)!;
  if (lines === R.brilliantBehind && moves[index]?.startsWith('N')) return { frame, line: 'mascot.brilliant.knight' };

  // Every other move is the same side's
  let occurrence = 0;
  for (let i = index - 2; i >= 0; i -= 2) if (linesOf(i) === lines) occurrence++;
  return { frame, line: lines[(occurrence + seed) % lines.length] };
}

/**
 * The game's end as he reacts to it: a mate on the board (its mover wins), or the recorded outcome at the
 * last move; none for an unknown or other ending, or a decisive one without a winner
 */
function endOf(occasion: Occasion, outcome: GameOutcome | undefined, mover: 'w' | 'b'): { kind: EndKind; winner: 'w' | 'b' | null } | null {
  if (occasion === 'checkmate') return { kind: 'checkmate', winner: mover };
  if (!outcome || outcome.termination === 'other') return null;
  const kind: EndKind = outcome.termination === 'timeout' && !outcome.winner ? 'timeoutDraw' : outcome.termination;
  if (DECISIVE.has(kind) !== (outcome.winner != null)) return null;
  return { kind, winner: outcome.winner };
}

/** A number from the game's moves, the same each time the game is opened */
export function gameSeed(moves: string[]): number {
  let hash = 5381;
  for (const char of moves.join(' ')) hash = ((hash * 33) ^ char.charCodeAt(0)) >>> 0;
  return hash;
}
