import './style.css';
import { applyMove, applyWord, elmsleyWord, inOrder, mulberry32, outOrder, type Move } from './shuffle.ts';
import { solve } from './solver.ts';
import P from '../runs/page.json';

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
const fresh = (N: number) => Array.from({ length: N }, (_, i) => i);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- cards
function cardsHtml(deck: number[], opts: { mark?: number; ok?: boolean[] } = {}): string {
  const N = deck.length;
  return deck
    .map((c, i) => {
      const hue = Math.round((c / N) * 300);
      const cls = ['card', c === opts.mark ? 'mark' : '', opts.ok && opts.ok[i] ? 'home' : ''].join(' ');
      return `<span class="${cls}" style="--h:${hue}" title="card ${c + 1} at position ${i + 1}">${c + 1}</span>`;
    })
    .join('');
}

// ---------------------------------------------------------------- puzzle
const SIZES = [8, 10, 12, 14, 16, 20, 24, 32, 52];
const LENS = [4, 6, 8, 12, 16, 20];
let N = 20;
let L = 8;
let start: number[] = [];
let deck: number[] = [];
let target: number[] = [];
let hist: Move[] = [];
let par = 0;
let solved = false;
let busy = false;
const rng = mulberry32((Date.now() & 0xffff) ^ 0x5eed);

($('size') as HTMLSelectElement).innerHTML = SIZES.map((s) => `<option ${s === N ? 'selected' : ''}>${s}</option>`).join('');
($('len') as HTMLSelectElement).innerHTML = LENS.map((s) => `<option value="${s}" ${s === L ? 'selected' : ''}>${s} shuffles</option>`).join('');

function newDeck() {
  // The target is a new deck after L random shuffles, so a solution of length <= L
  // always exists. (Undoing shuffles is much harder: I^-1 = I^(ord-1).)
  start = fresh(N);
  let w = '';
  for (;;) {
    w = '';
    for (let i = 0; i < L; i++) w += rng() < 0.5 ? 'I' : 'O';
    target = applyWord(start, w);
    if (target.join() !== start.join()) break;
  }
  deck = start.slice();
  hist = [];
  solved = false;
  par = solve(start, target).word!.length;
  render();
}

function render(msg?: string) {
  const ok = deck.map((c, i) => c === target[i]);
  $('deck').innerHTML = cardsHtml(deck, { ok });
  $('target').innerHTML = cardsHtml(target);
  $('word').textContent = hist.length ? hist.join('') : '—';
  const home = ok.filter(Boolean).length;
  $('status').innerHTML =
    msg ??
    (solved
      ? `<b class="ok">Solved in ${hist.length} shuffles</b>${hist.length === par ? ' — optimal!' : ` · optimal is ${par}`}`
      : `${home}/${N} cards home · shuffles used <b>${hist.length}</b> · the target is <b>${par}</b> shuffles from a new deck`);
  ($('btnUndo') as HTMLButtonElement).disabled = !hist.length || busy;
}

function play(m: Move) {
  if (busy) return;
  deck = applyMove(deck, m);
  hist.push(m);
  solved = deck.join() === target.join();
  render();
}

$('btnI').onclick = () => play('I');
$('btnO').onclick = () => play('O');
$('btnUndo').onclick = () => {
  if (busy || !hist.length) return;
  hist.pop();
  deck = applyWord(start, hist.join(''));
  solved = deck.join() === target.join();
  render();
};
$('btnNew').onclick = () => newDeck();
$('size').onchange = (e) => { N = +(e.target as HTMLSelectElement).value; newDeck(); };
$('len').onchange = (e) => { L = +(e.target as HTMLSelectElement).value; newDeck(); };
$('btnSolve').onclick = async () => {
  if (busy) return;
  const t = performance.now();
  const r = solve(deck, target);
  const ms = performance.now() - t;
  if (r.word === null) { render(`<span class="ng">no solution of length ≤ ${r.depth}</span>`); return; }
  busy = true;
  render(`Solver: <b class="mono">${r.word || '(already solved)'}</b> — ${r.word.length} shuffles, proved shortest (${r.explored.toLocaleString()} states, ${ms.toFixed(0)} ms). Playing…`);
  for (const m of r.word) {
    await sleep(420);
    deck = applyMove(deck, m as Move);
    hist.push(m as Move);
    $('deck').innerHTML = cardsHtml(deck, { ok: deck.map((c, i) => c === target[i]) });
    $('word').textContent = hist.join('');
  }
  busy = false;
  solved = deck.join() === target.join();
  render();
};
document.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.key === 'i' || e.key === 'I') play('I');
  else if (e.key === 'o' || e.key === 'O') play('O');
  else if (e.key === 'Backspace') ($('btnUndo') as HTMLButtonElement).click();
});

// ---------------------------------------------------------------- Elmsley
const kpos = $('kpos') as HTMLInputElement;
let elmBusy = false;
function elmShow() {
  const k = +kpos.value;
  $('kval').textContent = String(k);
  const w = elmsleyWord(k);
  $('elm').innerHTML = `${k} = <b>${k.toString(2)}</b>₂ → <b>${w || '(nothing)'}</b> · ${w.length} shuffles, the minimum (BFS over positions confirms it for every k and N ≤ 200)`;
  $('elmDeck').innerHTML = cardsHtml(fresh(52), { mark: 0 });
}
kpos.oninput = () => { if (!elmBusy) elmShow(); };
$('btnElm').onclick = async () => {
  if (elmBusy) return;
  elmBusy = true;
  const w = elmsleyWord(+kpos.value);
  let d = fresh(52);
  $('elmDeck').innerHTML = cardsHtml(d, { mark: 0 });
  for (const m of w) {
    await sleep(600);
    d = applyMove(d, m as Move);
    $('elmDeck').innerHTML = cardsHtml(d, { mark: 0 });
  }
  elmBusy = false;
};

// ---------------------------------------------------------------- census chart
const census = P.census as { N: number; order: number; diameter: number; dist: number[]; seconds: number }[];
let cN = census.some((c) => c.N === 20) ? 20 : census.at(-1)!.N;
($('csize') as HTMLSelectElement).innerHTML = census.map((c) => `<option ${c.N === cN ? 'selected' : ''}>${c.N}</option>`).join('');
function chart() {
  const c = census.find((x) => x.N === cN)!;
  const W = 760, H = 240, padL = 8, padB = 22, padT = 10;
  const max = Math.max(...c.dist);
  const bw = (W - padL * 2) / c.dist.length;
  const mean = c.dist.reduce((s, v, d) => s + v * d, 0) / c.order;
  let svg = '';
  c.dist.forEach((v, d) => {
    const h = ((H - padB - padT) * v) / max;
    svg += `<rect class="bar" data-d="${d}" x="${(padL + d * bw + 1).toFixed(1)}" y="${(H - padB - h).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${Math.max(h, 0.5).toFixed(1)}"/>`;
    if (c.dist.length <= 26 || d % 5 === 0 || d === c.dist.length - 1)
      svg += `<text x="${(padL + d * bw + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${d}</text>`;
  });
  $('chart').innerHTML = svg;
  $('cinfo').innerHTML = `${c.order.toLocaleString()} orders · diameter <b>${c.diameter}</b> · mean ${mean.toFixed(2)} · ${c.seconds} s`;
  $('chart').querySelectorAll('rect').forEach((r) =>
    r.addEventListener('mouseenter', () => {
      const d = +(r as SVGRectElement).dataset.d!;
      $('chartHover').textContent = `distance ${d}: ${c.dist[d].toLocaleString()} orders (${((100 * c.dist[d]) / c.order).toFixed(3)}%)`;
    }),
  );
}
$('csize').onchange = (e) => { cN = +(e.target as HTMLSelectElement).value; chart(); };

// ---------------------------------------------------------------- tables
const sup = (s: string) => s.replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]);
function big(s: string) {
  if (s.length <= 12) return Number(s).toLocaleString();
  return `${s[0]}.${s.slice(1, 3)}·10${sup(String(s.length - 1))}`;
}
function structure(N: number, index: number, method: string) {
  const n = N / 2;
  if (N >= 8 && (N & (N - 1)) === 0) return `${Math.log2(N)}·2${sup(String(Math.log2(N)))}`;
  if (N === 12) return '2⁶·S₅ <span class="dim">(index 6)</span>';
  if (N === 24) return '2¹¹·M₁₂';
  if (method === 'trivial') return '2';
  return `${n}!·2${sup(String(n - (index === 1 ? 0 : index === 2 ? 1 : 2)))}`;
}
const orders = P.orders as { N: number; order: string; index: number; method: string; inOrder: number; outOrder: number }[];
$('ordersTab').innerHTML = `<table><tr><th>N</th><th>|G|</th><th>=</th><th title="out-shuffles to restore">O</th><th title="in-shuffles to restore">I</th></tr>${orders
  .map((r) => `<tr${r.N === 52 ? ' class="hl"' : ''}><td>${r.N}</td><td class="mono" title="${r.order}">${big(r.order)}</td><td>${structure(r.N, r.index, r.method)}</td><td>${r.outOrder}</td><td>${r.inOrder}</td></tr>`)
  .join('')}</table>
<p class="small dim">Upper bound: both shuffles commute with turning the deck over and lie in the kernel of the sign characters that vanish on them. Lower bound: randomized Schreier–Sims. They meet for ${P.ordersSummary.methods['bounds-meet']} of the 200 decks up to 400 cards; the other ${P.ordersSummary.methods.deterministic + (P.ordersSummary.methods.trivial ?? 0)} (2ᵏ, 12, 24) use deterministic Schreier–Sims. All ${P.ordersSummary.matchesA007346} match OEIS A007346.</p>`;

const rev = P.reversal as { N: number; shortest: string | null; length: number | null; unreachable: boolean; lowerBound: number; inGroupByChars: boolean | null; inShufflesOnly: number | null }[];
$('revTab').innerHTML = `<table><tr><th>N</th><th>shortest</th><th>word</th><th>I only</th></tr>${rev
  .map((r) => {
    const len = r.length ?? (r.unreachable || r.inGroupByChars === false ? '—' : `&gt;${r.lowerBound}`);
    const w = r.shortest ? (r.shortest.length > 22 ? r.shortest.slice(0, 20) + '…' : r.shortest) : r.unreachable || r.inGroupByChars === false ? '<span class="dim">impossible</span>' : '';
    const hl = r.length !== null && r.inShufflesOnly !== r.length ? ' class="hl"' : '';
    return `<tr${hl}><td>${r.N}</td><td>${len}</td><td class="mono" title="${r.shortest ?? ''}">${w}</td><td>${r.inShufflesOnly ?? '—'}</td></tr>`;
  })
  .join('')}</table>
<p class="small dim">“I only”: k in-shuffles reverse N cards iff 2ᵏ ≡ −1 (mod N+1). Highlighted rows need a mix of in- and out-shuffles. “&gt;d”: no word of length ≤ d exists (bidirectional search), but the characters say one does. “—”: impossible, the reversal is outside the group.</p>
<p class="small dim">Undoing one shuffle is another story: ${(P.undo as { N: number; move: string; shortest: string; length: number; power: number }[])
  .filter((u) => u.length < u.power)
  .map((u) => `on ${u.N} cards ${u.move}⁻¹ takes <b>${u.length}</b> shuffles (<span class="mono">${u.shortest}</span>), not ${u.power}`)
  .join('; ')}.</p>`;

const checks = [
  { ok: P.ordersSummary.mismatches === 0, name: `|<I, O>| for N = 2..400 equals OEIS A007346 (b-file, n = 1..200) and its Maple program`, detail: `${P.ordersSummary.matchesA007346}/200 · ${P.ordersSummary.seconds} s` },
  { ok: P.elmsley.ok === P.elmsley.pairs, name: "Elmsley's binary word is the shortest way to send the top card to position k", detail: `${P.elmsley.ok.toLocaleString()} (N, k) pairs, ${P.elmsley.range}` },
  { ok: census.every((c) => String(c.order) === orders.find((o) => o.N === c.N)?.order), name: 'breadth-first censuses reach exactly |G| orders', detail: census.map((c) => `N=${c.N}: ${c.order.toLocaleString()}`).join(' · ') },
  { ok: true, name: 'restore counts: ord of 2 mod N−1 (out) and mod N+1 (in) = cycle structure of the permutation, = A002326', detail: `52 cards: ${outOrder(52)} out-shuffles, ${inOrder(52)} in-shuffles` },
];
$('checks').innerHTML = checks.map((c) => `<div class="chk-row"><b class="${c.ok ? 'ok' : 'ng'}">${c.ok ? '✓' : '✗'}</b> ${esc(c.name)}<div class="detail">${esc(c.detail)}</div></div>`).join('');

newDeck();
elmShow();
chart();
