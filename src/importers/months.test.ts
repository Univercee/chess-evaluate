import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { chessComSource } from './chesscom';
import { lichessSource } from './lichess';

// The visitor is in Moscow (UTC+3): 1 December 01:00 there is still 30 November in UTC
beforeAll(() => {
  vi.stubEnv('TZ', 'Europe/Moscow');
});
afterAll(() => {
  vi.unstubAllEnvs();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const PGN = '1. e4 e5 *';
const chessComGame = (endUtc: string) => ({
  pgn: PGN,
  rules: 'chess',
  end_time: Date.parse(endUtc) / 1000,
  time_class: 'blitz',
  white: { username: 'me', rating: 1500, result: 'win' },
  black: { username: 'other', rating: 1500, result: 'resigned' },
});

/** A fake Chess.com API: archive months (YYYY/MM) with their games */
function fakeChessCom(user: string, months: Record<string, ReturnType<typeof chessComGame>[]>) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      calls.push(url);
      const base = `https://api.chess.com/pub/player/${user}/games/`;
      if (url === `${base}archives`) return Response.json({ archives: Object.keys(months).map((m) => base + m) });
      const month = url.slice(base.length);
      return months[month] ? Response.json({ games: months[month] }) : new Response('', { status: 404 });
    })
  );
  return calls;
}

describe('Chess.com months follow the visitor\'s time zone', () => {
  it('a game on 1 December at 01:00 in Moscow is in December, though the platform files it in November', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T07:00:00Z'));
    fakeChessCom('dec1', {
      '2026/11': [chessComGame('2026-11-15T12:00:00Z'), chessComGame('2026-11-30T22:00:00Z')],
    });
    const { archives } = await chessComSource.fetchArchives('dec1');
    expect(archives).toEqual([
      { year: 2026, month: 12 },
      { year: 2026, month: 11 },
    ]);
    const december = await chessComSource.fetchGames('dec1', { year: 2026, month: 12 });
    expect(december.games.map((g) => new Date(g.endTime!).toISOString())).toEqual(['2026-11-30T22:00:00.000Z']);
    const november = await chessComSource.fetchGames('dec1', { year: 2026, month: 11 });
    expect(november.games.map((g) => new Date(g.endTime!).toISOString())).toEqual(['2026-11-15T12:00:00.000Z']);
  });

  it("doesn't list the current month when nothing ends in it yet", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T07:00:00Z'));
    fakeChessCom('quiet', { '2026/11': [chessComGame('2026-11-15T12:00:00Z')] });
    const { archives } = await chessComSource.fetchArchives('quiet');
    expect(archives).toEqual([{ year: 2026, month: 11 }]);
  });

  it('takes a month from its neighbours, newest first, and loses no game', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T07:00:00Z'));
    fakeChessCom('mid', {
      // 31 August 22:00 UTC is 1 September in Moscow, but September isn't listed: it stays in August
      '2026/08': [chessComGame('2026-08-31T22:00:00Z'), chessComGame('2026-08-10T10:00:00Z')],
      '2026/10': [chessComGame('2026-10-05T10:00:00Z'), chessComGame('2026-10-31T21:30:00Z')],
      '2026/11': [chessComGame('2026-11-20T10:00:00Z'), chessComGame('2026-11-02T10:00:00Z')],
    });
    const { archives } = await chessComSource.fetchArchives('mid');
    expect(archives.map((a) => `${a.year}/${a.month}`)).toEqual(['2026/11', '2026/10', '2026/8']);
    const november = await chessComSource.fetchGames('mid', { year: 2026, month: 11 });
    expect(november.games.map((g) => new Date(g.endTime!).toISOString())).toEqual([
      '2026-11-20T10:00:00.000Z',
      '2026-11-02T10:00:00.000Z',
      '2026-10-31T21:30:00.000Z',
    ]);
    const august = await chessComSource.fetchGames('mid', { year: 2026, month: 8 });
    expect(august.games).toHaveLength(2);
  });
});

describe('Lichess months follow the visitor\'s time zone', () => {
  it('asks for the month from local midnight on the 1st', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T07:00:00Z'));
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(url);
        if (url.endsWith('/user/me')) return Response.json({ username: 'Me', createdAt: Date.parse('2026-11-20T00:00:00Z') });
        return new Response('');
      })
    );
    const { archives } = await lichessSource.fetchArchives('me');
    expect(archives).toEqual([
      { year: 2026, month: 12 },
      { year: 2026, month: 11 },
    ]);
    await lichessSource.fetchGames('Me', { year: 2026, month: 12 });
    const params = new URL(urls[1]).searchParams;
    // 1 December 00:00 in Moscow = 30 November 21:00 UTC
    expect(params.get('since')).toBe(String(Date.parse('2026-11-30T21:00:00Z')));
    expect(params.get('until')).toBe(String(Date.parse('2026-12-31T21:00:00Z') - 1));
  });
});
