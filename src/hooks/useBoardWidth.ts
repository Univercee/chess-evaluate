import { useEffect, useState } from 'react';

/**
 * Board width in px for the screens with a board: viewport width minus page padding (2 × 16px)
 * and the evaluation bar column (40px + 8px gap), capped at 600. Clamped so a transiently tiny
 * viewport never yields a negative size.
 */
const currentWidth = () => Math.max(120, Math.min(600, document.documentElement.clientWidth - 32 - 48));

export function useBoardWidth() {
  // Measured before the first paint: starting at 600 and shrinking after it shifted the layout (CLS)
  const [boardWidth, setBoardWidth] = useState(currentWidth);
  useEffect(() => {
    const updateWidth = () => setBoardWidth(currentWidth());
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);
  return boardWidth;
}
