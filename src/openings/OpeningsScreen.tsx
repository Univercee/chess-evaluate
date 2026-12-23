import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { ArrowUpDown, ChevronDown, RotateCcw, Search } from 'lucide-react';
import { Chess, Square } from 'chess.js';
import { useLocation, useNavigate } from 'react-router';
import type { OpenGameState } from '../App';
import { useTapToMove } from '../board/useTapToMove';
import { usePromotion } from '../board/promotion';
import { BOARD_ANIMATION_MS, NO_SELECT } from '../components/boardConfig';
import { MoveNavigator } from '../components/MoveNavigator';
import { moveActions } from '../fx/context';
import { buildLine, GameLine } from '../gameLine';
import { useBoardLayout } from '../hooks/useBoardWidth';
import { useStableCallback } from '../hooks/useStableCallback';
import { getLocale, Language, t, useLanguage } from '../i18n';
import { withLang } from '../routing';
import { useSoundSettings } from '../sound/prefs';
import { useMoveSound } from '../sound/useMoveSound';
import { moveNumberLabel, startInfo } from '../startPosition';
import {
  bookMoves,
  BookTree,
  CatalogEntry,
  CatalogFamily,
  continuations,
  detectOpening,
  loadBookTree,
  loadCatalog,
  loadOpeningBook,
  openingAt,
  openingFamily,
  OpeningBook,
  searchCatalog,
} from './book';
import { openingName } from './names';

const BOARD_STYLE = {
  ...NO_SELECT,
  borderRadius: '4px',
  boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
  // Two quick taps on nearby squares (a move in two taps) aren't a double-tap zoom on iOS
  touchAction: 'manipulation',
};

/** Search results shown at first, and added by "Show more" */
const RESULTS_STEP = 50;

const START = startInfo();
const CARD = 'bg-gray-800 rounded-lg p-3';
const ROW = 'w-full flex items-baseline gap-2 px-2 py-1 rounded text-left text-sm text-gray-200 hover:bg-gray-700 transition-colors';
const BUTTON =
  'flex items-center justify-center gap-1.5 py-1.5 text-sm bg-gray-700 hover:bg-gray-600 disabled:opacity-40 disabled:hover:bg-gray-700 text-white rounded-md transition-colors';

/** "1. e4 e5 2. Nf3" */
const lineText = (moves: string[]) => moves.map((san, i) => (i % 2 === 0 ? `${moveNumberLabel(i, START)} ${san}` : san)).join(' ');

/**
 * An opening's name next to another one's: without what they share ("Najdorf Variation, English Attack"
 * after "Najdorf Variation" → "English Attack"), as the difference is what doesn't fit in a narrow row
 */
function shortName(name: string, current?: string): string {
  if (!current || name === current) return name;
  const family = openingFamily(name);
  const shared = name.startsWith(current) && /^[:,]/.test(name.slice(current.length)) ? current : family === openingFamily(current) ? family : '';
  return name.slice(shared.length).replace(/^[:,]\s*/, '') || name;
}

/** For tooltips: the name in the site's language with the English one, which games and books use too */
function fullName(name: string, language: Language): string {
  const translated = openingName(name, language);
  return translated === name ? name : `${translated} · ${name}`;
}

/** Navigation state that opens a line on this screen (a player's opening in the analysis) */
export interface OpenLineState {
  /** SAN moves from the standard starting position */
  openLine: string[];
}

interface Theory {
  book: OpeningBook;
  tree: BookTree;
  catalog: CatalogFamily[];
}

/**
 * Openings screen: a board to walk through opening theory, with the opening's name and the book moves
 * from the position, and a searchable list of every named opening. No engine runs here. The names are
 * shown in the site's language (names.ts); shortName and the rest work on the tables' English ones.
 */
export function OpeningsScreen({ hidden = false }: { hidden?: boolean }) {
  const navigate = useNavigate();
  const language = useLanguage();
  const layout = useBoardLayout();
  // There is no evaluation bar here: on phones the board takes its room too
  const boardWidth = layout.compact ? Math.min(600, layout.boardWidth + layout.column) : layout.boardWidth;

  const [theory, setTheory] = useState<Theory | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => {
    setFailed(false);
    Promise.all([loadOpeningBook(), loadBookTree(), loadCatalog()])
      .then(([book, tree, catalog]) => setTheory({ book, tree, catalog }))
      .catch(() => setFailed(true));
  };
  useEffect(load, []);

  // The line on the board and the position shown in it (number of moves). `id` changes with every
  // opening picked from the list: the board jumps there without a move's sound
  const [{ id, moves }, setLine] = useState<{ id: number; moves: string[] }>({ id: 0, moves: [] });
  const [ply, setPly] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);

  // The line's positions; a new move plays only itself (src/gameLine.ts)
  const lastLine = useRef<GameLine>();
  const line = useMemo(() => buildLine(moves, undefined, lastLine.current), [moves]);
  useEffect(() => {
    lastLine.current = line;
  }, [line]);
  const fen = line.fens[ply];

  // What theory says about the position shown
  const position = useMemo(() => {
    if (!theory) return null;
    const { book, tree } = theory;
    const shown = moves.slice(0, ply);
    const lastBookPly = bookMoves(tree, shown).lastIndexOf(true) + 1;
    // The tables match lines by each side's moves, whatever their order: keep what can be played here
    const legal = new Set(new Chess(fen).moves().map((san) => san.replace(/[+#]$/, '')));
    return {
      opening: detectOpening(book, shown.join(' ')),
      lastBookPly,
      inTheory: lastBookPly === ply,
      next: continuations(tree, shown)
        .filter(({ san }) => legal.has(san))
        .map((move) => ({ ...move, opening: openingAt(book, [...shown, move.san]) })),
    };
  }, [theory, moves, ply, fen]);

  // A move from the shown position, by hand or from the list; it drops any later moves, unless it is
  // the line's own next move
  const makeMove = (move: string | { from: string; to: string; promotion: string }) => {
    try {
      const { san } = new Chess(fen).move(move);
      if (moves[ply] !== san) setLine({ id, moves: [...moves.slice(0, ply), san] });
      setPly(ply + 1);
      return true;
    } catch {
      return false;
    }
  };

  const boardRef = useRef<HTMLDivElement>(null);
  const openLine = (line: string[]) => {
    // The tables' moves, spelled as the board does (checks)
    const sans = buildLine(line).moves.map((move) => move.san);
    setLine({ id: id + 1, moves: sans });
    setPly(sans.length);
    // Below xl the list is under the board
    boardRef.current?.scrollIntoView({ block: 'nearest' });
  };

  // A line sent here by another screen; the state is cleared, so going back or reloading doesn't open it again
  const location = useLocation();
  useEffect(() => {
    const state = location.state as OpenLineState | null;
    if (!state?.openLine) return;
    openLine(state.openLine);
    navigate({ pathname: location.pathname, search: window.location.search }, { replace: true, state: null });
  }, [location.state]);

  // A pawn reaching the last rank first asks for the piece
  const promotion = usePromotion(fen, (from, to, piece = 'q') => makeMove({ from, to, promotion: piece }));
  const tapMove = useTapToMove(fen, true, promotion.tryMove);

  const isAudible = useSoundSettings().soundOn && !hidden;
  const dropped = useRef(false);
  const lastMove = line.moves[ply - 1];
  useMoveSound({
    game: String(id),
    ply,
    fen,
    active: isAudible,
    actions: lastMove ? moveActions(lastMove) : [],
    dropped,
  });

  const onDrop = useStableCallback((from: string, to: string) => {
    dropped.current = tapMove.onPieceDrop(from, to);
    return dropped.current;
  });
  const onSquareClick = useStableCallback((square: Square) => tapMove.onSquareClick(square));
  const onPieceDragBegin = useStableCallback(tapMove.onPieceDragBegin);
  const onPieceDragEnd = useStableCallback(tapMove.onPieceDragEnd);

  const chessboard = useMemo(
    () => (
      <Chessboard
        position={fen}
        animationDuration={BOARD_ANIMATION_MS}
        boardWidth={boardWidth}
        boardOrientation={isFlipped ? 'black' : 'white'}
        // Declared parameters: the board checks onPieceDrop.length and moves the piece by itself when it's 0
        onPieceDrop={(from, to) => onDrop(from, to)}
        onSquareClick={onSquareClick}
        onPieceDragBegin={onPieceDragBegin}
        onPieceDragEnd={onPieceDragEnd}
        isDraggablePiece={tapMove.isDraggablePiece}
        customSquareStyles={tapMove.squareStyles}
        customBoardStyle={BOARD_STYLE}
        {...promotion.boardProps}
      />
    ),
    [fen, boardWidth, isFlipped, tapMove.squareStyles, onDrop, onSquareClick, onPieceDragBegin, onPieceDragEnd, tapMove.isDraggablePiece, promotion.boardProps.showPromotionDialog, promotion.boardProps.promotionToSquare]
  );

  const analyze = () => {
    const chess = new Chess();
    for (const san of moves) chess.move(san);
    const name = (theory && detectOpening(theory.book, moves.join(' '))?.name) || t('nav.openings');
    chess.setHeader('Event', name);
    const state: OpenGameState = {
      importGame: {
        platform: 'local',
        pgn: chess.pgn(),
        white: { name: t('player.white') },
        black: { name: t('player.black') },
      },
      searchedPlayer: '',
      perspective: isFlipped ? 'b' : 'w',
    };
    navigate(withLang('/analysis'), { state });
  };

  return (
    <div className={hidden ? 'hidden' : 'w-full'}>
      {/* As the other board screens: board centered, sidebar on the right from xl, under it otherwise */}
      <div className="w-full grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_auto_minmax(18rem,1fr)] gap-4 xl:gap-6 justify-items-center items-start">
        {/* The scroll margin is the sticky header's height */}
        <div ref={boardRef} className="relative xl:col-start-2 scroll-mt-16" style={{ width: boardWidth, height: boardWidth }}>
          {chessboard}
        </div>

        <aside className="flex flex-col gap-3 xl:!w-80 xl:justify-self-start" style={{ width: boardWidth }}>
          <section className={CARD} aria-label={t('openings.current')}>
            <div aria-live="polite">
              {!position ? (
                failed ? (
                  <p className="text-sm text-red-400">{t('openings.failed')}</p>
                ) : (
                  <p className="text-sm text-gray-400">{t('import.loading')}</p>
                )
              ) : (
                <>
                  <p className="font-semibold text-gray-100">
                    {position.opening?.name ? openingName(position.opening.name, language) : t(ply === 0 ? 'openings.start' : 'openings.unnamed')}
                    {position.opening?.eco && <span className="ml-2 font-mono text-xs font-normal text-gray-400">{position.opening.eco}</span>}
                  </p>
                  {!position.inTheory && <p className="mt-1 text-sm text-gray-400">{t('openings.outOfTheory')}</p>}
                </>
              )}
            </div>
            {failed && (
              <button onClick={load} className={`${BUTTON} mt-2 w-full`}>
                {t('openings.retry')}
              </button>
            )}
            {position && !position.inTheory && (
              <button onClick={() => setPly(position.lastBookPly)} className={`${BUTTON} mt-2 w-full`}>
                {t('openings.backToTheory')}
              </button>
            )}
            {position?.inTheory && (
              <>
                <h2 className="mt-3 mb-1 text-sm text-gray-400">{t('openings.bookMoves')}</h2>
                {position.next.length === 0 ? (
                  <p className="text-sm text-gray-400">{t('openings.lineEnd')}</p>
                ) : (
                  <ul className="max-h-56 overflow-y-auto scrollbar-thin bg-gray-900 rounded-md p-1">
                    {position.next.map(({ san, lines, opening }) => (
                      <li key={san}>
                        <button onClick={() => makeMove(san)} className={ROW}>
                          <span className="shrink-0 w-16 font-semibold">
                            <span className="font-mono text-xs font-normal text-gray-500">{moveNumberLabel(ply, START)}</span> {san}
                          </span>
                          <span className="flex-1 min-w-0 truncate text-xs text-gray-400" title={opening?.name && fullName(opening.name, language)}>
                            {/* A move that stays in the same opening repeats nothing */}
                            {opening?.name &&
                              opening.name !== position.opening?.name &&
                              openingName(shortName(opening.name, position.opening?.name), language)}
                          </span>
                          <span className="shrink-0 font-mono text-xs text-gray-400" title={`${t('openings.lines')}: ${lines}`}>
                            {lines}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>

          <MoveNavigator
            moves={moves}
            currentMoveIndex={ply}
            onMoveChange={setPly}
            emptyText={t('nav.emptyFreePlay')}
            keyboard={!hidden}
          />

          <div className="grid grid-cols-[2fr_3fr] gap-2">
            <button
              onClick={() => {
                setLine({ id: id + 1, moves: [] });
                setPly(0);
              }}
              disabled={moves.length === 0}
              className={BUTTON}
            >
              <RotateCcw className="w-4 h-4" aria-hidden />
              {t('openings.reset')}
            </button>
            <button onClick={() => setIsFlipped((flipped) => !flipped)} aria-pressed={isFlipped} className={BUTTON}>
              <ArrowUpDown className="w-4 h-4" aria-hidden />
              {t('game.flipBoard')}
            </button>
            <button
              onClick={analyze}
              disabled={moves.length === 0}
              className="col-span-2 flex items-center justify-center gap-1.5 py-2 text-sm bg-steel-blue hover:bg-steel-blue-dark disabled:opacity-40 text-white rounded-md font-medium transition-colors"
            >
              <Search className="w-4 h-4" aria-hidden />
              {t('openings.analyze')}
            </button>
          </div>

          {theory && <Catalog catalog={theory.catalog} onOpen={(entry) => openLine(entry.moves)} />}
        </aside>
      </div>
    </div>
  );
}

/** Every named opening: families that open into their variations, or the matches of a search */
function Catalog({ catalog, onOpen }: { catalog: CatalogFamily[]; onOpen: (entry: CatalogEntry) => void }) {
  const [query, setQuery] = useState('');
  const [openFamily, setOpenFamily] = useState<string | null>(null);
  const [limit, setLimit] = useState(RESULTS_STEP);
  const language = useLanguage();
  const results = useMemo(() => searchCatalog(catalog, query, (name) => openingName(name, language)), [catalog, query, language]);
  const isSearching = query.trim() !== '';

  // A family's variations by their shown names; its own line stays first
  const variations = (family: CatalogFamily) => {
    const rows = family.entries.map((entry) => ({ entry, label: openingName(shortName(entry.name, family.name), language) }));
    if (language === 'en') return rows;
    const isOwn = ({ entry }: { entry: CatalogEntry }) => Number(entry.name === family.name);
    return rows.sort((a, b) => isOwn(b) - isOwn(a) || a.label.localeCompare(b.label, getLocale()));
  };

  const entryRow = (entry: CatalogEntry, label: ReactNode = openingName(entry.name, language)) => (
    <li key={entry.name}>
      <button onClick={() => onOpen(entry)} className={ROW} title={fullName(entry.name, language)}>
        <span className="shrink-0 w-7 font-mono text-xs text-gray-400">{entry.eco}</span>
        <span className="flex-1 min-w-0">
          <span className="block">{label}</span>
          <span className="block text-xs text-gray-400">{lineText(entry.moves)}</span>
        </span>
      </button>
    </li>
  );

  return (
    <section className={CARD} aria-label={t('openings.all')}>
      <h2 className="mb-2 text-sm text-gray-400">{t('openings.all')}</h2>
      <input
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setLimit(RESULTS_STEP);
        }}
        placeholder={t('openings.searchPlaceholder')}
        aria-label={t('openings.search')}
        // 16px on phones: iOS zooms the page into a field with smaller text
        className="w-full mb-2 px-3 py-2 bg-gray-900 rounded-md text-base sm:text-sm text-gray-100 placeholder-gray-500 outline-none focus:ring-2 focus:ring-glow"
      />
      <div className="max-h-96 overflow-y-auto scrollbar-thin bg-gray-900 rounded-md p-1">
        {isSearching ? (
          results.length === 0 ? (
            <p className="px-2 py-1 text-sm text-gray-400">{t('openings.nothingFound')}</p>
          ) : (
            <>
              <ul>{results.slice(0, limit).map((entry) => entryRow(entry))}</ul>
              {results.length > limit && (
                <button onClick={() => setLimit(limit + RESULTS_STEP)} className={`${BUTTON} mt-1 w-full`}>
                  {t('openings.showMore')}
                </button>
              )}
            </>
          )
        ) : (
          <ul>
            {catalog.map((family) => {
              const isOpen = openFamily === family.name;
              return (
                <li key={family.name}>
                  <button onClick={() => setOpenFamily(isOpen ? null : family.name)} aria-expanded={isOpen} className={`${ROW} items-center`}>
                    <ChevronDown className={`w-4 h-4 shrink-0 text-gray-400 transition-transform ${isOpen ? '' : '-rotate-90'}`} aria-hidden />
                    <span className="flex-1 min-w-0">{openingName(family.name, language)}</span>
                    <span className="shrink-0 font-mono text-xs text-gray-400">{family.entries.length}</span>
                  </button>
                  {isOpen && (
                    <ul className="ml-3 pl-1 border-l border-gray-700">
                      {/* Without the family's name, which is right above */}
                      {variations(family).map(({ entry, label }) => entryRow(entry, label))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
