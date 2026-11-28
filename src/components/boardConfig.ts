/**
 * Duration (ms) of a piece's slide to its new square on every board. react-chessboard's default of
 * 300 ms felt sluggish when stepping through moves; keep it short but non-zero, so a move is still
 * visible as a move rather than a jump.
 */
export const BOARD_ANIMATION_MS = 120;

/**
 * Board badge intro (BoardMoveBadge, keyframes mb-intro in index.css): starts when the piece lands,
 * lasts BADGE_INTRO_MS, and from BADGE_INTRO_MOVE of it the large badge shrinks into the square's
 * corner. Keep these in step with .mb-intro / .mb-flash (duration, delay) and the 55% keyframe.
 * The blunder barrier (BlunderCube) fades out exactly while the badge moves to the corner.
 */
export const BADGE_INTRO_MS = 1100;
export const BADGE_INTRO_MOVE = 0.55;
