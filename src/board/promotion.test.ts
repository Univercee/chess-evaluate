import { describe, it, expect } from 'vitest';
import { isPromotion, promotionPiece } from './promotion';

/** White pawn on b7, Black pawn on g2, a rook on a8 to take */
const FEN = 'r3k3/1P6/8/8/8/8/6p1/4K3 w - - 0 1';

describe('isPromotion', () => {
  it('is a legal pawn move to the last rank, straight or taking', () => {
    expect(isPromotion(FEN, 'b7', 'b8')).toBe(true);
    expect(isPromotion(FEN, 'b7', 'a8')).toBe(true);
  });

  it('is not any other move, an illegal one or the other side\'s', () => {
    expect(isPromotion(FEN, 'e1', 'd2')).toBe(false);
    expect(isPromotion(FEN, 'b7', 'c8')).toBe(false);
    expect(isPromotion(FEN, 'g2', 'g1')).toBe(false);
    expect(isPromotion(FEN, 'h9', 'h8')).toBe(false);
  });
});

describe('promotionPiece', () => {
  it('takes the piece from the board\'s choice, a queen without one', () => {
    expect(promotionPiece('wN')).toBe('n');
    expect(promotionPiece('bR')).toBe('r');
    expect(promotionPiece('wB')).toBe('b');
    expect(promotionPiece(undefined)).toBe('q');
  });
});
