// 格子单位，y 轴向上。顺序为静止、东、北、西、南、东北、西北、西南、东南。
export const Q = 9
export const CS2 = 1 / 3
export const CX = Object.freeze([0, 1, 0, -1, 0, 1, -1, -1, 1] as const)
export const CY = Object.freeze([0, 0, 1, 0, -1, 1, 1, -1, -1] as const)
export const OPP = Object.freeze([0, 3, 4, 1, 2, 7, 8, 5, 6] as const)
export const WEIGHTS = Object.freeze([
  4 / 9,
  1 / 9, 1 / 9, 1 / 9, 1 / 9,
  1 / 36, 1 / 36, 1 / 36, 1 / 36,
] as const)

function checkCell(f: Float64Array, offset: number): void {
  if (!Number.isInteger(offset) || offset < 0 || offset + Q > f.length) {
    throw new RangeError('A D2Q9 cell requires nine consecutive populations')
  }
}

/** 将二阶平衡分布写入 out 中从 offset 开始的一个格点。 */
export function equilibrium(
  rho: number,
  ux: number,
  uy: number,
  out: Float64Array = new Float64Array(Q),
  offset = 0,
): Float64Array {
  checkCell(out, offset)
  if (!Number.isFinite(rho) || rho <= 0 || !Number.isFinite(ux) || !Number.isFinite(uy)) {
    throw new RangeError('Expected positive finite density and finite velocity')
  }

  const base = 1 - (ux * ux + uy * uy) / (2 * CS2)
  for (let i = 0; i < Q; i++) {
    const cu = (CX[i]! * ux + CY[i]! * uy) / CS2
    out[offset + i] = rho * WEIGHTS[i]! * (base + cu + 0.5 * cu * cu)
  }
  return out
}

/** 无外力时，零阶矩为密度，一阶矩为动量密度 ρu。 */
export function moments(f: Float64Array, offset = 0) {
  checkCell(f, offset)
  let rho = 0
  let jx = 0
  let jy = 0
  for (let i = 0; i < Q; i++) {
    const fi = f[offset + i]!
    rho += fi
    jx += CX[i]! * fi
    jy += CY[i]! * fi
  }
  if (!Number.isFinite(rho) || rho <= 0) {
    throw new RangeError('Non-positive or non-finite cell density')
  }
  return { rho, ux: jx / rho, uy: jy / rho }
}
