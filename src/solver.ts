// Optimal solver: the shortest word in I and O that turns one deck order into
// another. Branching factor is only 2, so a bidirectional breadth-first search
// (forward with the shuffles, backward with their inverses) reaches depth d
// after about 2 * 2^(d/2) states — any scramble of length <= ~36 is instant.
import { movePos, type Move } from './shuffle.ts';

const key = (d: ArrayLike<number>) => String.fromCharCode(...Array.from(d));

function forward(d: number[], m: Move): number[] {
  const N = d.length;
  const o = new Array<number>(N);
  for (let i = 0; i < N; i++) o[movePos(N, m, i)] = d[i];
  return o;
}

function backward(d: number[], m: Move): number[] {
  const N = d.length;
  const o = new Array<number>(N);
  for (let i = 0; i < N; i++) o[i] = d[movePos(N, m, i)];
  return o;
}

export interface SolveResult {
  word: string | null;
  explored: number;
  exhausted: boolean; // true if the whole reachable set was searched (no solution exists)
  depth: number; // no solution is shorter than this (when word is null: all words <= depth ruled out)
}

/**
 * Shortest word w with applyWord(start, w) == target, or null if none has
 * length <= maxDepth. Ties are broken deterministically (I before O).
 */
export function solve(start: number[], target: number[], maxDepth = 40, maxStates = 4_000_000): SolveResult {
  const ks = key(start), kt = key(target);
  if (ks === kt) return { word: '', explored: 1, exhausted: false, depth: 0 };
  // value: [parent key, move, depth]
  const F = new Map<string, [string, Move, number]>([[ks, ['', 'I', 0]]]);
  const B = new Map<string, [string, Move, number]>([[kt, ['', 'I', 0]]]);
  let fFront: number[][] = [start], bFront: number[][] = [target];
  let df = 0, db = 0;
  const unwind = (meet: string): string => {
    let w = '';
    for (let k = meet; k !== ks; ) {
      const [p, m] = F.get(k)!;
      w = m + w;
      k = p;
    }
    for (let k = meet; k !== kt; ) {
      const [p, m] = B.get(k)!;
      w = w + m;
      k = p;
    }
    return w;
  };
  while (df + db < maxDepth && F.size + B.size < maxStates) {
    if (!fFront.length || !bFront.length) return { word: null, explored: F.size + B.size, exhausted: true, depth: df + db };
    const goForward = fFront.length <= bFront.length;
    let best: string | null = null;
    let bestLen = Infinity;
    const next: number[][] = [];
    if (goForward) {
      for (const d of fFront) {
        const kd = key(d);
        for (const m of ['I', 'O'] as Move[]) {
          const e = forward(d, m);
          const ke = key(e);
          if (F.has(ke)) continue;
          F.set(ke, [kd, m, df + 1]);
          next.push(e);
          const hit = B.get(ke);
          if (hit && df + 1 + hit[2] < bestLen) {
            bestLen = df + 1 + hit[2];
            best = ke;
          }
        }
      }
      df++;
      fFront = next;
    } else {
      for (const d of bFront) {
        const kd = key(d);
        for (const m of ['I', 'O'] as Move[]) {
          const e = backward(d, m);
          const ke = key(e);
          if (B.has(ke)) continue;
          B.set(ke, [kd, m, db + 1]);
          next.push(e);
          const hit = F.get(ke);
          if (hit && hit[2] + db + 1 < bestLen) {
            bestLen = hit[2] + db + 1;
            best = ke;
          }
        }
      }
      db++;
      bFront = next;
    }
    if (best !== null) return { word: unwind(best), explored: F.size + B.size, exhausted: false, depth: bestLen };
  }
  return { word: null, explored: F.size + B.size, exhausted: false, depth: df + db };
}

/** Plain forward BFS (reference for tests): shortest word, or null. */
export function solveBrute(start: number[], target: number[], maxDepth: number): string | null {
  const kt = key(target);
  let front: [number[], string][] = [[start, '']];
  const seen = new Set([key(start)]);
  if (key(start) === kt) return '';
  for (let d = 0; d < maxDepth; d++) {
    const next: [number[], string][] = [];
    for (const [deck, w] of front)
      for (const m of ['I', 'O'] as Move[]) {
        const e = forward(deck, m);
        const k = key(e);
        if (k === kt) return w + m;
        if (!seen.has(k)) {
          seen.add(k);
          next.push([e, w + m]);
        }
      }
    front = next;
  }
  return null;
}
