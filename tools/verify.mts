// Claims rechecked by computation:
//  * Elmsley's binary rule is the shortest way to send the top card to k (N <= 200)
//  * the reverse task (card at k to the top): worst case per N
//  * shortest I/O word that reverses the deck, N = 4..52 (bidirectional BFS)
//  * Cayley-graph censuses agree with A007346
//   node tools/verify.mts   -> runs/verify.json
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { applyWord, characterBound, elmsleyWord, inOrder, outOrder, pairSign, positionWord, sign, type Perm } from '../src/shuffle.ts';
import { solve } from '../src/solver.ts';

const deck = (N: number) => Array.from({ length: N }, (_, i) => i);
const A007346 = new Map(readFileSync(new URL('../ref/b007346.txt', import.meta.url), 'utf8').trim().split('\n').map((l) => l.trim().split(/\s+/)).map(([n, a]) => [+n, a] as const));

// 1. Elmsley
let pairs = 0, ok = 0;
for (let N = 2; N <= 200; N += 2)
  for (let k = 0; k < N; k++) {
    pairs++;
    const w = positionWord(N, 0, k)!;
    if (w.length === elmsleyWord(k).length && applyWord(deck(N), elmsleyWord(k)).indexOf(0) === k) ok++;
  }
console.log('elmsley', ok, '/', pairs);

// 2. to the top
const toTop = [];
for (let N = 4; N <= 52; N += 2) {
  let worst = 0, at = 0, sum = 0;
  for (let k = 0; k < N; k++) {
    const w = positionWord(N, k, 0)!;
    sum += w.length;
    if (w.length > worst) { worst = w.length; at = k; }
  }
  toTop.push({ N, worst, at, word: positionWord(N, at, 0), mean: +(sum / N).toFixed(2) });
}
console.log('toTop 52', toTop.at(-1));

// 3. reversal
const reversal = [];
for (let N = 4; N <= 52; N += 2) {
  const t = performance.now();
  const r = solve(deck(N), deck(N).reverse(), 64, 6_000_000);
  const io = inOrder(N);
  let inOnly: number | null = null;
  for (let j = 1, x = 2 % (N + 1); j <= io; j++, x = (x * 2) % (N + 1)) if (x === N) { inOnly = j; break; }
  // membership by characters: valid when the group equals the character bound (all but 2^k >= 8, 12, 24)
  const rev = Int32Array.from(deck(N).reverse()) as Perm;
  const { chars } = characterBound(N);
  const val: Record<string, number> = { '1': 1, sgn: sign(rev), pairSgn: pairSign(rev), 'sgn·pairSgn': sign(rev) * pairSign(rev) };
  const exceptional = (N >= 8 && (N & (N - 1)) === 0) || N === 12 || N === 24;
  const inGroupByChars = exceptional ? null : chars.every((c) => val[c] === 1);
  if (r.word && applyWord(deck(N), r.word).join() !== deck(N).reverse().join()) throw new Error('bad reversal word');
  reversal.push({ N, shortest: r.word, length: r.word?.length ?? null, unreachable: r.exhausted, lowerBound: r.depth, inGroupByChars, inShufflesOnly: inOnly, explored: r.explored, ms: Math.round(performance.now() - t) });
  console.log('reversal', N, r.word?.length ?? (r.exhausted ? 'unreachable' : `>${r.depth}`), 'chars:', inGroupByChars, r.word, 'in-only', inOnly);
}

// 3b. undoing one shuffle (the inverse is not a shuffle)
const undo = [];
for (const N of [20, 52])
  for (const m of ['I', 'O']) {
    const r = solve(applyWord(deck(N), m), deck(N), 64, 8_000_000);
    undo.push({ N, move: m, shortest: r.word, length: r.word?.length ?? null, power: (m === 'I' ? inOrder(N) : outOrder(N)) - 1 });
  }
console.log('undo', undo);

// 4. censuses
const census: Record<string, { order: number; diameter: number; dist: number[] }> = {};
for (const f of ['cayley.json', 'cayley-sparse.json']) {
  const u = new URL(`../runs/${f}`, import.meta.url);
  if (existsSync(u)) Object.assign(census, JSON.parse(readFileSync(u, 'utf8')));
}
const censusCheck = Object.values(census).map((c: any) => ({ N: c.N, order: c.order, matchesA007346: String(c.order) === A007346.get(c.N / 2), diameter: c.diameter }));
console.log(censusCheck);
writeFileSync(new URL('../runs/verify.json', import.meta.url), JSON.stringify({ elmsley: { range: 'N = 2..200, every k', pairs, ok }, toTop, reversal, undo, censusCheck }, null, 1) + '\n');
console.log('done');
