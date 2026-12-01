import { describe, it, expect } from 'vitest';
import { journey, tablePath, exitProceeds, round1, walkBreaches, OPENING } from './model.js';
import { scoreRound, packCards, judgeBonus, SCORING } from './scoring.js';
import { leaderboard } from './leaderboard.js';
import { SECRETS } from '@private-pack';
import { IS_REAL_PACK } from '../../scenarios/flussi-energy/resolve.mjs';

const pct = x => Math.round(x * 1000) / 10;
const signed = (terms, extra = {}) => ({ outcome: 'signed', terms, trades: { f: 6, i: 6 }, rel: { f: 8, i: 8 }, facts: { f: 0, i: 0 }, ...extra });
const sweet = Object.fromEntries(SECRETS.filter(s => s.kind === 'sweet').map(s => [s.round, s.body.terms]));

describe('public cap table model', () => {
  it('a post-money SAFE stake is investment / cap', () => {
    expect(pct(round1({ cap: 4.5 }).s)).toBe(13.3);
    expect(pct(round1({ cap: 6 }).s)).toBe(10);
  });
  it('Numbers card R2: €8M pre and 14% pool gives 47.4% (public table of the kit)', () => {
    expect(pct(journey({ cap: 4.5, deadEquity: 2, rights: 2 }, { pre: 8, pool: 14 }).r2.founders)).toBe(47.4);
  });
  it('2x super pro-rata leaves the club €733k', () => {
    expect(Math.round(journey({ cap: 4.5, deadEquity: 2, rights: 0 }).r2.clubM * 1000)).toBe(733);
  });
  it('unsigned rounds default to the investors\' opening, never to a hidden number', () => {
    const p = tablePath({});
    expect(p.opts).toEqual({ 1: OPENING[1], 2: OPENING[2], 3: OPENING[3] });
  });
  it('flags walk-away breaches from a card', () => {
    expect(walkBreaches(1, {}, { cap: 3.8, deadEquity: 2, rights: 2 }, { cap: { min: 4 }, rights: { forbid: [0] } })).toEqual(['cap']);
  });
});

describe('scoring with the pack cards', () => {
  it('every round of the pack has three scoring cards and a sweet spot', () => {
    for (const r of [1, 2, 3]) { expect(packCards(SECRETS, r)).toHaveLength(3); expect(sweet[r]).toBeTruthy(); }
  });
  it('the sweet spot is inside every band, so both sides get the create-value bonus', () => {
    for (const r of [1, 2, 3]) {
      const s = scoreRound(r, signed(sweet[r]), {}, packCards(SECRETS, r), sweet);
      expect(s.f.create).toBe(15); expect(s.i.create).toBe(15);
    }
  });
  it('judges\' bonus: +5 or -5 per side, only with additional terms on a signed deal, 105 at most', () => {
    const cards = packCards(SECRETS, 1);
    const base = signed(sweet[1], { trades: { f: 10, i: 10 }, rel: { f: 10, i: 10 } });
    const none = scoreRound(1, { ...base, bonus: { f: 5, i: 5 } }, {}, cards, sweet);
    const extra = scoreRound(1, { ...base, extra: 'Earn-out per Luca', bonus: { f: 5, i: -5 } }, {}, cards, sweet);
    expect(none.f.bonus).toBe(0);
    expect(extra.f.total - none.f.total).toBe(5); expect(extra.i.total - none.i.total).toBe(-5);
    expect(judgeBonus({ outcome: 'argued', extra: 'x', bonus: { f: 5 } }, 'f')).toBe(0);
    expect(judgeBonus({ outcome: 'signed', extra: 'x', bonus: { f: 37 } }, 'f')).toBe(5);
    expect(extra.f.total).toBeLessThanOrEqual(SCORING.max);
  });
  it('leaderboard ranks per league over N rounds', () => {
    const teams = [1, 2].flatMap(k => [{ id: 's' + k, table_no: k, role: 'startup' }, { id: 'i' + k, table_no: k, role: 'investor' }]);
    const res = [{ table_no: 1, round: 1, status: 'scored', result: { f: { total: 80, rel: 8 }, i: { total: 60, rel: 7 } } },
      { table_no: 2, round: 1, status: 'scored', result: { f: { total: 70, rel: 9 }, i: { total: 75, rel: 7 } } }];
    const L = leaderboard(teams, res, 2);
    expect(L.startup[0].team.id).toBe('s1'); expect(L.investor[0].team.id).toBe('i2'); expect(L.overall[0].adj).toBe(57.5);
  });
});

// Numbers from the kit's solutions: they need the real pack and do not run on the public sample.
describe.skipIf(!IS_REAL_PACK)('kit v3 solutions (real pack only)', () => {
  // No literal sweet-spot numbers here: this file is public, the pack is not.
  it('sweet-spot path keeps every side within its objectives', () => {
    const { r1, r2, r3 } = journey(sweet[1], sweet[2], sweet[3]);
    expect(r2.founders).toBeGreaterThan(0.5); expect(r3.founders).toBeGreaterThan(0.38);
    expect(r1.s).toBeGreaterThanOrEqual(0.13); expect(r2.table.Brezza).toBeGreaterThan(0.13); expect(r3.table.Verdis).toBeGreaterThan(0.135);
  });
  it('the sweet spot is never the middle of a band or of the slider', () => {
    for (const r of [1, 2, 3]) for (const c of packCards(SECRETS, r).filter(c => c.type === 'num')) {
      const mid = (c.band[0] + c.band[1]) / 2;
      expect(Math.abs(mid - (c.lo + c.hi) / 2)).toBeGreaterThan(0.1);
    }
  });
  it('the sweet spot is off-centre: the two sides do not score the same', () => {
    for (const r of [1, 2, 3]) {
      const s = scoreRound(r, signed(sweet[r]), {}, packCards(SECRETS, r), sweet);
      expect(Math.abs(s.f.total - s.i.total)).toBeGreaterThan(1);
    }
  });
  it('demo table 2: a €46M Series A breaks the 38% walk-away and zeroes the startup claim value', () => {
    const prev = { 1: signed({ cap: 4.0, deadEquity: 0, rights: 1 }), 2: signed({ pre: 9, pool: 12, poolCheck: true, board: 1 }) };
    const s = scoreRound(3, signed({ pre: 46, mna: 2, partner: 2 }), prev, packCards(SECRETS, 3), sweet);
    expect(pct(s.founders)).toBe(37.3); expect(s.ownBreach).toBe(true); expect(s.f.claim).toBe(0);
  });
});
