import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  applyMove, applyWord, characterBound, elmsleyWord, inOrder, mulberry32, outOrder, permOrder,
  positionWord, provedOrder, randomSchreierSims, riffle, shuffleGroupOrder, shufflePerm, type Move,
} from '../src/shuffle.ts';
import { solve, solveBrute } from '../src/solver.ts';

const deck = (N: number) => Array.from({ length: N }, (_, i) => i);
const A007346 = new Map(
  readFileSync(new URL('../ref/b007346.txt', import.meta.url), 'utf8')
    .trim().split('\n').map((l) => l.trim().split(/\s+/)).map(([n, a]) => [+n, a] as const),
);

describe('shuffles', () => {
  it('position formulas agree with cutting the deck in half and interleaving', () => {
    for (let N = 2; N <= 60; N += 2)
      for (const m of ['I', 'O'] as Move[]) expect(applyMove(deck(N), m)).toEqual(riffle(deck(N), m));
  });

  it('52 cards: 8 out-shuffles or 52 in-shuffles restore the deck, 26 in-shuffles reverse it', () => {
    expect(outOrder(52)).toBe(8);
    expect(inOrder(52)).toBe(52);
    expect(applyWord(deck(52), 'O'.repeat(8))).toEqual(deck(52));
    expect(applyWord(deck(52), 'I'.repeat(26))).toEqual(deck(52).reverse());
  });

  it('restore counts are multiplicative orders of 2 (mod N-1 and mod N+1)', () => {
    for (let N = 4; N <= 200; N += 2) {
      expect(permOrder(shufflePerm(N, 'O'))).toBe(outOrder(N));
      expect(permOrder(shufflePerm(N, 'I'))).toBe(inOrder(N));
    }
  });

  it('2^k cards: k in-shuffles reverse the deck', () => {
    for (let k = 1; k <= 9; k++) expect(applyWord(deck(2 ** k), 'I'.repeat(k))).toEqual(deck(2 ** k).reverse());
  });
});

describe("Elmsley's binary rule", () => {
  it('is the shortest way to send the top card to position k, for every N <= 104', () => {
    for (let N = 2; N <= 104; N += 2)
      for (let k = 0; k < N; k++) {
        const w = positionWord(N, 0, k)!;
        expect(w).toBe(elmsleyWord(k));
        expect(applyWord(deck(N), w).indexOf(0)).toBe(k);
      }
  });
});

describe('group orders', () => {
  it('deterministic Schreier–Sims matches brute-force closure for N <= 12', () => {
    for (let N = 2; N <= 12; N += 2) {
      const seen = new Set([deck(N).join()]);
      const q = [deck(N)];
      for (let h = 0; h < q.length; h++)
        for (const m of ['I', 'O'] as Move[]) {
          const e = applyMove(q[h], m);
          if (!seen.has(e.join())) { seen.add(e.join()); q.push(e); }
        }
      expect(shuffleGroupOrder(N)).toBe(BigInt(seen.size));
    }
  });

  it('deterministic Schreier–Sims matches OEIS A007346 for N <= 60', () => {
    for (let N = 2; N <= 60; N += 2) expect(shuffleGroupOrder(N).toString()).toBe(A007346.get(N / 2));
  });

  it('randomized Schreier–Sims never overshoots, and meets the character bound except for 2^k (k >= 3), 12, 24', () => {
    for (let N = 4; N <= 64; N += 2) {
      const exact = shuffleGroupOrder(N);
      const { bound } = characterBound(N);
      expect(bound % exact).toBe(0n);
      const lazy = randomSchreierSims([shufflePerm(N, 'I'), shufflePerm(N, 'O')], bound, N, 2);
      expect(lazy.order <= exact).toBe(true);
      const exceptional = (N >= 8 && (N & (N - 1)) === 0) || N === 12 || N === 24;
      expect(bound === exact).toBe(!exceptional);
      expect(provedOrder(N).order).toBe(exact);
    }
  });
});

describe('solver', () => {
  it('bidirectional search agrees with plain BFS on random scrambles (N = 8..14)', () => {
    const rng = mulberry32(7);
    for (let t = 0; t < 60; t++) {
      const N = 8 + 2 * Math.floor(rng() * 4);
      const len = 1 + Math.floor(rng() * 12);
      let w = '';
      for (let i = 0; i < len; i++) w += rng() < 0.5 ? 'I' : 'O';
      const target = applyWord(deck(N), w);
      const fast = solve(deck(N), target).word!;
      expect(applyWord(deck(N), fast)).toEqual(target);
      expect(fast.length).toBe(solveBrute(deck(N), target, len)!.length);
    }
  });

  it('solves 52-card scrambles of length 24 optimally-or-shorter', () => {
    const rng = mulberry32(52);
    for (let t = 0; t < 5; t++) {
      let w = '';
      for (let i = 0; i < 24; i++) w += rng() < 0.5 ? 'I' : 'O';
      const target = applyWord(deck(52), w);
      const r = solve(deck(52), target);
      expect(applyWord(deck(52), r.word!)).toEqual(target);
      expect(r.word!.length).toBeLessThanOrEqual(24);
    }
  });
});
