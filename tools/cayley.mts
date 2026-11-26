// Full breadth-first census of the Cayley graph of <I, O> on N = 2n cards:
// how many deck orders are exactly d shuffles away from the fresh deck, and
// the diameter (the "God's number" of perfect shuffling).
//
// Every reachable order is centrally symmetric (the cards at positions i and
// N-1-i stay a pair), so a state is a permutation of the n pairs plus one
// orientation bit per pair. It is ranked into [0, n! 2^n) and visited sets
// are bitsets in SharedArrayBuffers; worker threads expand each level.
//
//   node tools/cayley.mts 4 6 8 ... 20      -> runs/cayley.json
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function fact(n: number): number {
  let f = 1;
  for (let i = 2; i <= n; i++) f *= i;
  return f;
}

// card c in 0..n-1 sits at position pos[c]; slot = min(pos, N-1-pos), bit = pos >= n
function makeCodec(N: number) {
  const n = N / 2;
  const F = new Array(n + 1).fill(0).map((_, i) => fact(i));
  const slot = new Int32Array(n);
  const used = new Uint8Array(n);
  function rank(slots: Int32Array, bits: number): number {
    let r = 0;
    for (let i = 0; i < n; i++) {
      let less = 0;
      for (let j = i + 1; j < n; j++) if (slots[j] < slots[i]) less++;
      r += less * F[n - 1 - i];
    }
    return r * 2 ** n + bits;
  }
  function unrank(r: number, slots: Int32Array): number {
    const bits = r % 2 ** n;
    let q = Math.floor(r / 2 ** n);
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
  }
  // move tables on (slot, bit) -> (slot', bit')
  function table(f: (i: number) => number) {
    const ts = new Int32Array(2 * n);
    for (let s = 0; s < n; s++)
      for (let b = 0; b < 2; b++) {
        const pos = b ? N - 1 - s : s;
        const p2 = f(pos);
        ts[2 * s + b] = p2 >= n ? 2 * (N - 1 - p2) + 1 : 2 * p2;
      }
    return ts;
  }
  const O = table((i) => (i === N - 1 ? N - 1 : (2 * i) % (N - 1)));
  const I = table((i) => (2 * i + 1) % (N + 1));
  return { n, size: fact(n) * 2 ** n, rank, unrank, O, I, slot };
}

if (isMainThread) {
  const here = fileURLToPath(import.meta.url);
  const out = new URL('../runs/cayley.json', import.meta.url);
  const sizes = process.argv.slice(2).map(Number);
  const results: Record<string, unknown> = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};
  const W = Math.max(1, availableParallelism() - 1);
  for (const N of sizes) {
    const t0 = performance.now();
    const { size } = makeCodec(N);
    const words = Math.ceil(size / 32);
    const visited = new SharedArrayBuffer(words * 4);
    const cur = new SharedArrayBuffer(words * 4);
    const next = new SharedArrayBuffer(words * 4);
    const counts = new SharedArrayBuffer(8 * W);
    const workers = Array.from({ length: W }, (_, k) => new Worker(here, { workerData: { N, k, W, visited, cur, next, counts } }));
    const run = (phase: string, bufs: [SharedArrayBuffer, SharedArrayBuffer]) =>
      Promise.all(workers.map((w) => new Promise<void>((res) => { w.once('message', () => res()); w.postMessage({ phase, a: bufs[0], b: bufs[1] }); })));
    // identity: slots 0..n-1 in order, all bits 0 -> rank 0
    new Uint32Array(visited)[0] = 1;
    new Uint32Array(cur)[0] = 1;
    const dist: number[] = [1];
    let a = cur, b = next;
    for (;;) {
      await run('expand', [a, b]);
      await run('merge', [a, b]);
      const c = new Float64Array(counts).reduce((x, y) => x + y, 0);
      if (c === 0) break;
      dist.push(c);
      [a, b] = [b, a];
      process.stdout.write(`N=${N} d=${dist.length - 1} count=${c} (${((performance.now() - t0) / 1000).toFixed(1)} s)\n`);
    }
    for (const w of workers) await w.terminate();
    const total = dist.reduce((x, y) => x + y, 0);
    results[N] = { N, order: total, diameter: dist.length - 1, dist, seconds: +((performance.now() - t0) / 1000).toFixed(1) };
    console.log(`N=${N} order=${total} diameter=${dist.length - 1} ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    writeFileSync(out, JSON.stringify(results, null, 1) + '\n');
  }
  console.log('done');
} else {
  const { N, k, W, visited, counts } = workerData as { N: number; k: number; W: number; visited: SharedArrayBuffer; counts: SharedArrayBuffer };
  const C = makeCodec(N);
  const n = C.n;
  const V = new Uint32Array(visited);
  const cnt = new Float64Array(counts);
  const words = V.length;
  const lo = Math.floor((words * k) / W), hi = Math.floor((words * (k + 1)) / W);
  const slots = new Int32Array(n), s2 = new Int32Array(n);
  parentPort!.on('message', ({ phase, a, b }: { phase: string; a: SharedArrayBuffer; b: SharedArrayBuffer }) => {
    const A = new Uint32Array(a), B = new Uint32Array(b);
    if (phase === 'expand') {
      for (let w = lo; w < hi; w++) {
        let x = A[w];
        while (x) {
          const t = 31 - Math.clz32(x & -x);
          x &= x - 1;
          const r = w * 32 + t;
          const bits = C.unrank(r, slots);
          for (const T of [C.I, C.O]) {
            let nb = 0;
            for (let c = 0; c < n; c++) {
              const v = T[2 * slots[c] + ((bits >>> c) & 1)];
              s2[c] = v >> 1;
              nb |= (v & 1) << c;
            }
            const r2 = C.rank(s2, nb);
            const w2 = Math.floor(r2 / 32), m = 1 << (r2 % 32);
            if (!(V[w2] & m) && !(B[w2] & m)) Atomics.or(B, w2, m);
          }
        }
      }
    } else {
      // B := B & ~V ; V |= B ; A := 0 (A becomes next level's scratch)
      let c = 0;
      for (let w = lo; w < hi; w++) {
        const nw = (B[w] & ~V[w]) >>> 0;
        B[w] = nw;
        V[w] |= nw;
        A[w] = 0;
        if (nw) {
          let y = nw;
          y = y - ((y >>> 1) & 0x55555555);
          y = (y & 0x33333333) + ((y >>> 2) & 0x33333333);
          c += (((y + (y >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
        }
      }
      cnt[k] = c;
    }
    parentPort!.postMessage(0);
  });
}
