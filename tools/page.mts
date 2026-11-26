// Small slice of runs/*.json that the page imports.
//   node tools/page.mts   -> runs/page.json
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const read = (f: string) => JSON.parse(readFileSync(new URL(`../runs/${f}`, import.meta.url), 'utf8'));
const orders = read('orders.json');
const verify = read('verify.json');
const census: Record<string, any> = {};
for (const f of ['cayley.json', 'cayley-sparse.json']) if (existsSync(new URL(`../runs/${f}`, import.meta.url))) Object.assign(census, read(f));
const keep = new Set([64, 100, 128, 200, 256, 300, 400]);
const page = {
  ordersSummary: orders.summary,
  orders: orders.rows.filter((r: any) => r.N <= 60 || keep.has(r.N)).map(({ N, order, index, method, inOrder, outOrder }: any) => ({ N, order, index, method, inOrder, outOrder })),
  census: Object.values(census).sort((a: any, b: any) => a.N - b.N).map(({ N, order, diameter, dist, seconds }: any) => ({ N, order, diameter, dist, seconds })),
  elmsley: verify.elmsley,
  toTop: verify.toTop,
  reversal: verify.reversal.map(({ N, shortest, length, unreachable, lowerBound, inGroupByChars, inShufflesOnly }: any) => ({ N, shortest, length, unreachable, lowerBound, inGroupByChars, inShufflesOnly })),
  undo: verify.undo,
};
writeFileSync(new URL('../runs/page.json', import.meta.url), JSON.stringify(page) + '\n');
console.log('page.json', JSON.stringify(page).length, 'bytes');
