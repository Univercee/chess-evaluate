import { LoadFailed } from '../components/LazyScreen';
import { t } from '../i18n';

/**
 * The board's frame: a square reserved before the board is measured, so nothing below shifts (CLS).
 * From lg its width sets the board's column: up to 600px, less on a short window so the controls below
 * fit on the screen too (header, move, buttons and title take ~15rem)
 */
export const FRAME_CLASS = 'w-full aspect-square lg:w-[min(600px,max(360px,calc(100svh_-_15rem)))]';

/** In place of ShowcaseGame while its chunk loads: the frame, the move's line, the buttons and the title, as high;
 *  a note in the frame if it failed to load */
export function ShowcaseGamePlaceholder({ failed }: { failed: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 w-full">
      <div className={`${FRAME_CLASS} flex items-center justify-center`}>{failed && <LoadFailed />}</div>
      <div className="h-7" />
      <div className="h-9" />
      <p className="px-4 text-xs text-gray-500 text-center">{t('landing.gameTitle')}</p>
    </div>
  );
}

/** In place of Shade's card (MoveCommentary), as high as its two layouts: phones (COMPACT_BELOW) and the rest */
export function ShowcaseShadePlaceholder() {
  return <div className="h-[126px] min-[728px]:h-[220px]" />;
}
