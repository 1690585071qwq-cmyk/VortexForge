import { CS2, CX, CY, OPP, Q, WEIGHTS, moments } from './lattice.ts'

export const MAGIC = 3 / 16

export interface TrtRates {
  readonly tauPlus: number
  readonly tauMinus: number
  readonly omegaPlus: number
  readonly omegaMinus: number
}

/** ν 以格子单位给出。每组参数只需计算一次松弛率。 */
export function trtRates(nu: number): TrtRates {
  const tauPlus = 0.5 + nu / CS2
  const tauMinus = 0.5 + MAGIC / (tauPlus - 0.5)
  if (!Number.isFinite(tauPlus) || !Number.isFinite(tauMinus) || tauPlus <= 0.5 || tauMinus <= 0.5) {
    throw new RangeError('Viscosity must yield finite TRT relaxation times above 0.5')
  }
  return { tauPlus, tauMinus, omegaPlus: 1 / tauPlus, omegaMinus: 1 / tauMinus }
}

/** 单格原地碰撞，不做迁移。每对相反方向共享偶分量，奇分量符号相反。 */
export function collideTRT(f: Float64Array, rates: TrtRates, offset = 0): void {
  const { rho, ux, uy } = moments(f, offset)
  const { omegaPlus, omegaMinus } = rates
  const base = 1 - (ux * ux + uy * uy) / (2 * CS2)

  // 静止方向只有偶分量。
  const rest = f[offset]!
  f[offset] = rest - omegaPlus * (rest - rho * WEIGHTS[0] * base)

  for (let i = 1; i < Q; i++) {
    const j = OPP[i]!
    if (j < i) continue

    const fi = f[offset + i]!
    const fj = f[offset + j]!
    const cu = (CX[i]! * ux + CY[i]! * uy) / CS2
    const wRho = WEIGHTS[i]! * rho
    const evenEq = wRho * (base + 0.5 * cu * cu)
    const oddEq = wRho * cu
    const even = omegaPlus * (0.5 * (fi + fj) - evenEq)
    const odd = omegaMinus * (0.5 * (fi - fj) - oddEq)
    f[offset + i] = fi - (even + odd)
    f[offset + j] = fj - (even - odd)
  }
}
