// Breadth-first census for deck sizes whose group is tiny compared with
// n! 2^n (N = 24: the group is 2^11 : M12, 194,641,920 elements inside a
// rank space of 12! 2^12 ≈ 2·10^12). Visited states are kept as one sorted
// Float64Array of ranks; each level is sorted, deduplicated and merged in.
//
//   node tools/cayley-sparse.mts 24      -> runs/cayley-sparse.json
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

function fact(n: number): number {
  let f = 1;
  for (let i = 2; i <= n; i++) f *= i;
  return f;
}

const out = new URL('../runs/cayley-sparse.json', import.meta.url);
const results: Record<string, unknown> = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};

for (const N of process.argv.slice(2).map(Number)) {
  if (fact(N / 2) * 2 ** (N / 2) > Number.MAX_SAFE_INTEGER) throw new Error(`N=${N}: rank space exceeds 2^53`);
  const t0 = performance.now();
  const n = N / 2;
  const F = Array.from({ length: n + 1 }, (_, i) => fact(i));
  const P = 2 ** n;
  const used = new Uint8Array(n);
  const slots = new Int32Array(n), s2 = new Int32Array(n);
  const rank = (s: Int32Array, bits: number) => {
    let r = 0;
    for (let i = 0; i < n; i++) {
      let less = 0;
      for (let j = i + 1; j < n; j++) if (s[j] < s[i]) less++;
      r += less * F[n - 1 - i];
    }
    return r * P + bits;
  };
  const unrank = (r: number) => {
    const bits = r % P;
    let q = Math.floor(r / P);
    used.fill(0);
    for (let i = 0; i < n; i++) {
      let k = Math.floor(q / F[n - 1 - i]);
      q -= k * F[n - 1 - i];
      let s = 0;
      for (;; s++) if (!used[s] && k-- === 0) break;
      used[s] = 1;
      slots[i] = s;
    }
    return bits;
  };
  const table = (f: (i: number) => number) => {
    const ts = new Int32Array(2 * n);
    for (let s = 0; s < n; s++)
      for (let b = 0; b < 2; b++) {
        const p2 = f(b ? N - 1 - s : s);
        ts[2 * s + b] = p2 >= n ? 2 * (N - 1 - p2) + 1 : 2 * p2;
      }
    return ts;
  };
  const moves = [table((i) => (2 * i + 1) % (N + 1)), table((i) => (i === N - 1 ? N - 1 : (2 * i) % (N - 1)))];

  let visited = new Float64Array([0]);
  let frontier = new Float64Array([0]);
  const dist = [1];
  while (frontier.length) {
    const cand = new Float64Array(frontier.length * 2);
    let m = 0;
    for (let f = 0; f < frontier.length; f++) {
      const bits = unrank(frontier[f]);
      for (const T of moves) {
        let nb = 0;
        for (let c = 0; c < n; c++) {
          const v = T[2 * slots[c] + ((bits >>> c) & 1)];
          s2[c] = v >> 1;
          nb |= (v & 1) << c;
        }
        cand[m++] = rank(s2, nb);
      }
    }
    cand.sort();
    // unique and not visited (merge walk)
    const fresh = new Float64Array(m);
    let k = 0, v = 0;
    for (let i = 0; i < m; i++) {
      const x = cand[i];
      if (i && x === cand[i - 1]) continue;
      while (v < visited.length && visited[v] < x) v++;
      if (v < visited.length && visited[v] === x) continue;
      fresh[k++] = x;
    }
    frontier = fresh.slice(0, k);
    if (!k) break;
    const merged = new Float64Array(visited.length + k);
    let i = 0, j = 0, o = 0;
    while (i < visited.length || j < k) merged[o++] = j >= k || (i < visited.length && visited[i] < frontier[j]) ? visited[i++] : frontier[j++];
    visited = merged;
    dist.push(k);
    console.log(`N=${N} d=${dist.length - 1} count=${k} (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  }
  const total = dist.reduce((x, y) => x + y, 0);
  results[N] = { N, order: total, diameter: dist.length - 1, dist, seconds: +((performance.now() - t0) / 1000).toFixed(1) };
  console.log(`N=${N} order=${total} diameter=${dist.length - 1} ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  const fresh = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};
  Object.assign(fresh, { [N]: results[N] });
  writeFileSync(out, JSON.stringify(fresh, null, 1) + '\n');
}
console.log('done');
