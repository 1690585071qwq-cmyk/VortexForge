/** Serializable rules for the CLI, archived evidence, and future browser controls. */
export const rules = {
  version: 1,
  source: {
    title: 'Schäfer & Turek (1996), Benchmark Computations of Laminar Flow Around a Cylinder',
    url: 'https://www.mathematik.tu-dortmund.de/lsiii/cms/papers/SchaeferTurek1996.pdf#page=13',
    case: 'DFG 2D-2', page: 13, table: 4,
  },
  reference: { st: [0.295, 0.305], cdMax: [3.22, 3.24], clMax: [0.99, 1.01] },
  windowsSeconds: { short: 1, long: 6 },
  stability: {
    advectiveTransits: 2, lookbackSeconds: 6, blocks: 3, cyclesPerBlock: 4,
    relativeSpan: { period: 0.01, cdMean: 0.005, clPeakToPeak: 0.02, clMeanByPeakToPeak: 0.01 },
  },
  minCycles: 8,
  maxSplitDifference: { st: 0.01, cdMax: 0.005, clMax: 0.02 },
  maxFftDifference: 0.03,
} as const

export type Metric = keyof typeof rules.reference
export type Verdict = 'insufficient-evidence' | 'within-reference' | 'outside-reference'
