// Exact group orders of <I, O> for every deck N = 2..400, rechecked against
// the OEIS b-file of A007346 (n = 1..200) and the Maple program printed there,
// plus the in-/out-shuffle restore counts against A002326.
//
//   node --stack-size=65500 tools/orders.mts   -> runs/orders.json
import { readFileSync, writeFileSync } from 'node:fs';
import { provedOrder, inOrder, outOrder, shufflePerm, permOrder, factorial } from '../src/shuffle.ts';

const bfile = (name: string) => {
  const m = new Map<number, string>();
  for (const line of readFileSync(new URL(`../ref/${name}`, import.meta.url), 'utf8').split('\n')) {
    const t = line.trim().split(/\s+/);
    if (t.length === 2 && !line.startsWith('#')) m.set(+t[0], t[1]);
  }
  return m;
};
const A007346 = bfile('b007346.txt');
const A002326 = bfile('b002326.txt');

// Maple program of A007346 (N. J. A. Sloane, 2016), transcribed
function maple(n: number): bigint {
  const f = factorial(n);
  if (n === 1) return 2n;
  if (n % 2 === 1) return f * 2n ** BigInt(n - 1);
  if (n === 6) return 2n ** 9n * 3n * 5n;
  if (n === 12) return 2n ** 17n * 27n * 5n * 11n;
  if (n === 2) return 8n;
  if (n % 4 === 2) return f * 2n ** BigInt(n);
  let k = 1, np = n;
  while (np % 2 === 0) { np /= 2; k++; }
  return n === 2 ** (k - 1) ? BigInt(k) * 2n ** BigInt(k) : f * 2n ** BigInt(n - 2);
}

const rows = [];
let bad = 0;
const t0 = performance.now();
for (let N = 2; N <= 400; N += 2) {
  const n = N / 2;
  const t = performance.now();
  const r = provedOrder(N, n);
  const ms = performance.now() - t;
  const oeis = A007346.get(n);
  const okB = oeis === r.order.toString();
  const okM = maple(n) === r.order;
  const io = inOrder(N), oo = outOrder(N);
  const okIn = A002326.get(n) === String(io) && permOrder(shufflePerm(N, 'I')) === io;
  const okOut = N === 2 ? oo === 1 : A002326.get(n - 1) === String(oo) && permOrder(shufflePerm(N, 'O')) === oo;
  if (!okB || !okM || !okIn || !okOut) { bad++; console.log('MISMATCH', N, { okB, okM, okIn, okOut }); }
  rows.push({ N, order: r.order.toString(), digits: r.order.toString().length, index: r.index, method: r.method, inOrder: io, outOrder: oo, ms: +ms.toFixed(1) });
  if (N % 50 === 0) console.log(`N=${N} ${r.method} index=${r.index} ${ms.toFixed(0)} ms`);
}
const summary = {
  range: 'N = 2..400 (n = 1..200)',
  matchesA007346: rows.length - bad,
  mismatches: bad,
  methods: rows.reduce((m: Record<string, number>, r) => ((m[r.method] = (m[r.method] ?? 0) + 1), m), {}),
  seconds: +((performance.now() - t0) / 1000).toFixed(1),
};
console.log(summary);
writeFileSync(new URL('../runs/orders.json', import.meta.url), JSON.stringify({ summary, rows }, null, 1) + '\n');
console.log('done');
