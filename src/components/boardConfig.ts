/**
 * Duration (ms) of a piece's slide to its new square on every board. react-chessboard's default of
 * 300 ms felt sluggish when stepping through moves; keep it short but non-zero, so a move is still
 * visible as a move rather than a jump.
 */
export const BOARD_ANIMATION_MS = 120;

/**
 * Nothing on a board is selectable: its coordinates (letters and digits) got selected by a double
 * click, or a long press on a phone. Spread in every board's customBoardStyle (its root)
 */
export const NO_SELECT = { userSelect: 'none', WebkitUserSelect: 'none' } as const;

/**
 * Board badge intro (BoardMoveBadge, keyframes mb-intro in index.css): starts when the piece lands,
 * lasts BADGE_INTRO_MS, and from BADGE_INTRO_MOVE of it the large badge shrinks into the square's
 * corner. Keep these in step with .mb-intro / .mb-flash (duration, delay) and the 55% keyframe.
 * The blunder barrier (BlunderCube) fades out exactly while the badge moves to the corner.
 */
export const BADGE_INTRO_MS = 1100;
export const BADGE_INTRO_MOVE = 0.55;

/**
 * The knight's impact (KnightImpact, keyframes ik-* in index.css; a brilliant knight move), a prelude
 * played before the move while the board still shows the position before it: the knight's eye lights up
 * red and bursts, an ink "impact frame" flashes over the board with a red cross on the eye, a shockwave
 * runs out from the knight, then the knight dashes to its square (the board's own slide). Times in ms
 * from the showing. The knight dashes at IMPACT_LEAD_MS at the earliest, later when the pieces the wave
 * pushed take longer to settle (src/fx/impact.ts: impactLeadMs); everything else of the move waits for it.
 */
export const IMPACT_BURST_AT = 260;
export const IMPACT_FRAME_AT = 330;
export const IMPACT_FRAME_MS = 260;
export const IMPACT_FLARE_AT = 400;
export const IMPACT_WAVE_AT = 660;
export const IMPACT_LEAD_MS = 840;
/** A piece pushed by the shockwave, and the pieces' hop when the knight lands (QuakeBoard) */
export const IMPACT_PUSH_MS = 460;
export const IMPACT_HOP_MS = 380;
