// Perfect (faro) shuffles of a deck of N = 2n cards.
//
// Positions are 0-indexed from the top. A permutation is stored as a
// "position map": p[i] = where the card now at position i goes.
//
//   out-shuffle O: the top card stays on top.     i -> 2i      (mod N-1), N-1 fixed
//   in-shuffle  I: the top card goes to second.   i -> 2i + 1  (mod N+1)

export type Move = 'I' | 'O';
export type Perm = Int32Array;

export function outPos(N: number, i: number): number {
  return i === N - 1 ? N - 1 : (2 * i) % (N - 1);
}

export function inPos(N: number, i: number): number {
  return (2 * i + 1) % (N + 1);
}

export function movePos(N: number, m: Move, i: number): number {
  return m === 'O' ? outPos(N, i) : inPos(N, i);
}

export function shufflePerm(N: number, m: Move): Perm {
  const p = new Int32Array(N);
  for (let i = 0; i < N; i++) p[i] = movePos(N, m, i);
  return p;
}

/** deck[i] = card at position i. Returns the deck after one shuffle. */
export function applyMove<T>(deck: readonly T[], m: Move): T[] {
  const N = deck.length;
  const out = new Array<T>(N);
  for (let i = 0; i < N; i++) out[movePos(N, m, i)] = deck[i];
  return out;
}

export function applyWord<T>(deck: readonly T[], word: string): T[] {
  let d = deck.slice();
  for (const c of word) d = applyMove(d, c as Move);
  return d;
}

/** Riffle-style construction straight from the definition (cut in half, interleave). */
export function riffle<T>(deck: readonly T[], m: Move): T[] {
  const n = deck.length / 2;
  const top = deck.slice(0, n);
  const bottom = deck.slice(n);
  const out: T[] = [];
  for (let k = 0; k < n; k++) {
    if (m === 'O') out.push(top[k], bottom[k]);
    else out.push(bottom[k], top[k]);
  }
  return out;
}

/** Multiplicative order of a mod m (gcd(a, m) = 1, m >= 2). */
export function multOrder(a: number, m: number): number {
  if (m === 1) return 1;
  let x = a % m;
  let k = 1;
  while (x !== 1) {
    x = (x * a) % m;
    k++;
    if (k > m) throw new Error(`no order: ${a} mod ${m}`);
  }
  return k;
}

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

/** Order of a permutation = lcm of its cycle lengths. */
export function permOrder(p: ArrayLike<number>): number {
  const N = p.length;
  const seen = new Uint8Array(N);
  let l = 1;
  for (let i = 0; i < N; i++) {
    if (seen[i]) continue;
    let c = 0;
    for (let j = i; !seen[j]; j = p[j]) {
      seen[j] = 1;
      c++;
    }
    l = (l / gcd(l, c)) * c;
  }
  return l;
}

/** Number of out-shuffles that restore N cards: ord of 2 mod N-1. */
export function outOrder(N: number): number {
  return N === 2 ? 1 : multOrder(2, N - 1);
}

/** Number of in-shuffles that restore N cards: ord of 2 mod N+1. */
export function inOrder(N: number): number {
  return multOrder(2, N + 1);
}

/**
 * Shortest I/O word that moves the card at position `from` to position `to`.
 * Plain BFS over the N positions (ties broken in favour of I first, then O,
 * which reproduces Elmsley's binary rule for from = 0).
 */
export function positionWord(N: number, from: number, to: number): string | null {
  const prev = new Int32Array(N).fill(-1);
  const how: Move[] = new Array(N);
  prev[from] = from;
  const q = [from];
  for (let h = 0; h < q.length; h++) {
    const x = q[h];
    if (x === to) break;
    for (const m of ['I', 'O'] as Move[]) {
      const y = movePos(N, m, x);
      if (prev[y] === -1) {
        prev[y] = x;
        how[y] = m;
        q.push(y);
      }
    }
  }
  if (prev[to] === -1) return null;
  let w = '';
  for (let x = to; x !== from; x = prev[x]) w = how[x] + w;
  return w;
}

/** Elmsley's rule: write k in binary, read 1 = in, 0 = out (leading 1 included). */
export function elmsleyWord(k: number): string {
  if (k === 0) return '';
  return k.toString(2).replace(/1/g, 'I').replace(/0/g, 'O');
}

// ---------------------------------------------------------------------------
// Schreier–Sims (Knuth's formulation, "Efficient representation of perm
// groups", 1991). Gives the exact order of <I, O> for any deck size.

function compose(a: Perm, b: Perm): Perm {
  // apply a, then b
  const n = a.length;
  const c = new Int32Array(n);
  for (let i = 0; i < n; i++) c[i] = b[a[i]];
  return c;
}

function invert(a: Perm): Perm {
  const c = new Int32Array(a.length);
  for (let i = 0; i < a.length; i++) c[a[i]] = i;
  return c;
}

function isIdentity(a: Perm): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== i) return false;
  return true;
}

interface Level {
  base: number;
  T: Perm[];
  U: Map<number, Perm>;
  Uinv: Map<number, Perm>;
}

export class PermGroup {
  readonly n: number;
  readonly levels: Level[] = [];

  constructor(n: number, gens: Perm[]) {
    this.n = n;
    for (const g of gens) this.add(0, g);
  }

  contains(g: Perm): boolean {
    return this.member(0, g);
  }

  private member(k: number, g: Perm): boolean {
    let p = g;
    for (let i = k; i < this.levels.length; i++) {
      const L = this.levels[i];
      const j = p[L.base];
      const ui = L.Uinv.get(j);
      if (!ui) return false;
      p = compose(p, ui);
    }
    return isIdentity(p);
  }

  private add(k: number, g: Perm): void {
    if (this.member(k, g)) return;
    if (k === this.levels.length) {
      let b = 0;
      while (g[b] === b) b++;
      const id = new Int32Array(this.n);
      for (let i = 0; i < this.n; i++) id[i] = i;
      this.levels.push({ base: b, T: [], U: new Map([[b, id]]), Uinv: new Map([[b, id]]) });
    }
    const L = this.levels[k];
    L.T.push(g);
    for (const s of [...L.U.values()]) this.coset(k, compose(s, g));
  }

  private coset(k: number, g: Perm): void {
    const L = this.levels[k];
    const j = g[L.base];
    const ui = L.Uinv.get(j);
    if (ui) {
      this.add(k + 1, compose(g, ui));
      return;
    }
    L.U.set(j, g);
    L.Uinv.set(j, invert(g));
    for (const t of [...L.T]) this.coset(k, compose(g, t));
  }

  order(): bigint {
    let o = 1n;
    for (const L of this.levels) o *= BigInt(L.U.size);
    return o;
  }

  baseLength(): number {
    return this.levels.length;
  }
}

export function shuffleGroupOrder(N: number): bigint {
  if (N === 2) return 2n; // I swaps the two cards, O is the identity
  return new PermGroup(N, [shufflePerm(N, 'I'), shufflePerm(N, 'O')]).order();
}

export function factorial(n: number): bigint {
  let f = 1n;
  for (let i = 2n; i <= BigInt(n); i++) f *= i;
  return f;
}

// ---------------------------------------------------------------------------
// Fast exact orders for big decks: an upper bound from linear characters and
// a lower bound from randomized Schreier–Sims. When they meet, the order is
// proved (both bounds are rigorous; only the running time is random).

/** Both shuffles commute with turning the deck over: i -> N-1-i. */
export function isCentrallySymmetric(p: Perm): boolean {
  const N = p.length;
  for (let i = 0; i < N; i++) if (p[N - 1 - i] !== N - 1 - p[i]) return false;
  return true;
}

/** Sign of p as a permutation of the N positions (+1 / -1). */
export function sign(p: ArrayLike<number>): number {
  const N = p.length;
  const seen = new Uint8Array(N);
  let s = 1;
  for (let i = 0; i < N; i++) {
    if (seen[i]) continue;
    let c = 0;
    for (let j = i; !seen[j]; j = p[j]) {
      seen[j] = 1;
      c++;
    }
    if (c % 2 === 0) s = -s;
  }
  return s;
}

/** Sign of the permutation p induces on the n pairs {i, N-1-i}. */
export function pairSign(p: ArrayLike<number>): number {
  const N = p.length;
  const n = N / 2;
  const q = new Int32Array(n);
  for (let i = 0; i < n; i++) q[i] = Math.min(p[i], N - 1 - p[i]);
  return sign(q);
}

/**
 * Upper bound: <I, O> lies in the hyperoctahedral group B_n (order n! 2^n),
 * and inside the kernel of every linear character of B_n that is trivial on
 * both generators. B_n/[B_n, B_n] = C2 x C2 for n >= 2, generated by `sign`
 * and `pairSign`, so the bound is n! 2^n / #{trivial characters}.
 */
export function characterBound(N: number): { bound: bigint; index: number; chars: string[] } {
  const n = N / 2;
  const gens = [shufflePerm(N, 'I'), shufflePerm(N, 'O')];
  for (const g of gens) if (!isCentrallySymmetric(g)) throw new Error('not centrally symmetric');
  const chars: string[] = ['1'];
  const triv = (f: (p: Perm) => number) => gens.every((g) => f(g) === 1);
  if (n >= 2) {
    if (triv(sign)) chars.push('sgn');
    if (triv(pairSign)) chars.push('pairSgn');
    if (triv((p) => sign(p) * pairSign(p))) chars.push('sgn·pairSgn');
  }
  const index = chars.length;
  return { bound: (factorial(n) << BigInt(n)) / BigInt(index), index, chars };
}

/** Small deterministic PRNG (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface RLevel {
  base: number;
  gens: Perm[];
  u: Map<number, Perm>;
  uinv: Map<number, Perm>;
}

/**
 * Randomized Schreier–Sims. Every level's orbit is an orbit of a subgroup of
 * the true stabilizer, so the product of orbit lengths is always a lower
 * bound for |G|. Stops when it reaches `target` (then |G| >= target) or after
 * `patience` consecutive random elements sift to the identity.
 */
export function randomSchreierSims(gens: Perm[], target: bigint, seed = 1, patience = 64) {
  const n = gens[0].length;
  const rng = mulberry32(seed);
  const levels: RLevel[] = [];
  const id = new Int32Array(n);
  for (let i = 0; i < n; i++) id[i] = i;
  const order = () => levels.reduce((o, L) => o * BigInt(L.u.size), 1n);

  function extend(L: RLevel, h: Perm) {
    L.gens.push(h);
    const queue: number[] = [];
    for (const [beta, ub] of [...L.u]) {
      const g = h[beta];
      if (!L.u.has(g)) {
        const ug = compose(ub, h);
        L.u.set(g, ug);
        L.uinv.set(g, invert(ug));
        queue.push(g);
      }
    }
    for (let q = 0; q < queue.length; q++) {
      const beta = queue[q];
      const ub = L.u.get(beta)!;
      for (const s of L.gens) {
        const g = s[beta];
        if (!L.u.has(g)) {
          const ug = compose(ub, s);
          L.u.set(g, ug);
          L.uinv.set(g, invert(ug));
          queue.push(g);
        }
      }
    }
  }

  function sift(g: Perm): [Perm, number] {
    let p = g;
    for (let i = 0; i < levels.length; i++) {
      const ui = levels[i].uinv.get(p[levels[i].base]);
      if (!ui) return [p, i];
      p = compose(p, ui);
    }
    return [p, levels.length];
  }

  function addResidue(h: Perm, j: number) {
    if (j === levels.length) {
      let b = 0;
      while (h[b] === b) b++;
      levels.push({ base: b, gens: [], u: new Map([[b, id]]), uinv: new Map([[b, id]]) });
    }
    for (let i = 0; i <= j; i++) extend(levels[i], h);
  }

  for (const g of gens) {
    const [h, j] = sift(g);
    if (!isIdentity(h)) addResidue(h, j);
  }
  // product replacement
  const pool = [...gens, ...gens, ...gens, ...gens, ...gens].slice(0, Math.max(10, gens.length));
  while (pool.length < 10) pool.push(gens[pool.length % gens.length]);
  let acc: Perm = id;
  const step = () => {
    const a = Math.floor(rng() * pool.length);
    let b = Math.floor(rng() * (pool.length - 1));
    if (b >= a) b++;
    pool[a] = rng() < 0.5 ? compose(pool[a], pool[b]) : compose(pool[b], pool[a]);
    acc = compose(acc, pool[a]);
    return acc;
  };
  for (let i = 0; i < 60; i++) step();
  let quiet = 0;
  let sifts = 0;
  while (order() < target && quiet < patience) {
    const [h, j] = sift(step());
    sifts++;
    if (isIdentity(h)) quiet++;
    else {
      quiet = 0;
      addResidue(h, j);
    }
  }
  return { order: order(), baseLength: levels.length, sifts, strongGens: levels.length ? levels[0].gens.length : 0 };
}

/**
 * Proved order of <I, O> on N cards: character upper bound met by the
 * randomized lower bound; if they do not meet (the exceptional decks), fall
 * back to deterministic Schreier–Sims.
 */
export function provedOrder(N: number, seed = 1) {
  if (N === 2) return { order: 2n, method: 'trivial' as const, bound: 2n, index: 1 };
  const { bound, index } = characterBound(N);
  const r = randomSchreierSims([shufflePerm(N, 'I'), shufflePerm(N, 'O')], bound, seed);
  if (r.order === bound) return { order: bound, method: 'bounds-meet' as const, bound, index, sifts: r.sifts };
  return { order: shuffleGroupOrder(N), method: 'deterministic' as const, bound, index, sifts: r.sifts };
}
