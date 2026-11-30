// Statistics for the labs: agreement between graders (Lab 3) and
// pass@k / pass^k over repeated agent trials (Lab 4). Plain functions so the
// npm scripts stay thin and the maths is unit-tested.

export interface AgreementResult {
  n: number;
  /** Share of items where both graders gave the same verdict. */
  observed: number;
  /** Agreement expected by chance from each grader's pass rate. */
  expected: number;
  /** Cohen's kappa: (observed − expected) / (1 − expected). */
  kappa: number;
  /** Counts: [a pass & b pass, a pass & b fail, a fail & b pass, a fail & b fail]. */
  table: { bothPass: number; aPassBFail: number; aFailBPass: number; bothFail: number };
}

/** Cohen's kappa for two graders' pass/fail verdicts on the same items. */
export function cohensKappa(a: boolean[], b: boolean[]): AgreementResult {
  if (a.length !== b.length) throw new Error(`grader lists differ in length (${a.length} vs ${b.length})`);
  const n = a.length;
  if (!n) throw new Error('no items to compare');
  const table = { bothPass: 0, aPassBFail: 0, aFailBPass: 0, bothFail: 0 };
  a.forEach((x, i) => {
    const y = b[i]!;
    if (x && y) table.bothPass++;
    else if (x) table.aPassBFail++;
    else if (y) table.aFailBPass++;
    else table.bothFail++;
  });
  const observed = (table.bothPass + table.bothFail) / n;
  const pa = (table.bothPass + table.aPassBFail) / n;
  const pb = (table.bothPass + table.aFailBPass) / n;
  const expected = pa * pb + (1 - pa) * (1 - pb);
  const kappa = expected === 1 ? 1 : (observed - expected) / (1 - expected);
  return { n, observed, expected, kappa, table };
}

/** The usual reading of a kappa value (Landis & Koch). */
export function kappaLabel(k: number): string {
  if (k < 0) return 'worse than chance';
  if (k <= 0.2) return 'slight';
  if (k <= 0.4) return 'fair';
  if (k <= 0.6) return 'moderate';
  if (k <= 0.8) return 'substantial';
  return 'almost perfect';
}

/** C(n, k) as a float, exact enough for the trial counts used in class. */
function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

export interface PassKResult {
  /** Trials run (n) and passed (c). */
  n: number;
  c: number;
  k: number;
  /** Chance that at least one of k trials passes (unbiased estimator, Chen et al. 2021). */
  passAtK: number;
  /** Chance that all k trials pass, estimated as C(c, k) / C(n, k). */
  passPowK: number;
}

/** pass@k and pass^k from n recorded trials of which c passed. */
export function passK(n: number, c: number, k: number): PassKResult {
  if (k < 1 || k > n) throw new Error(`k must be between 1 and the number of trials (${n}), got ${k}`);
  if (c < 0 || c > n) throw new Error(`passed trials (${c}) must be between 0 and ${n}`);
  const passAtK = n - c < k ? 1 : 1 - choose(n - c, k) / choose(n, k);
  const passPowK = choose(c, k) / choose(n, k);
  return { n, c, k, passAtK, passPowK };
}
