import { trtRates } from './collision.ts'

// Schäfer & Turek (1996), §2.1–2.2, Fig. 1. 用整数厘米检查网格对齐。
const cm = { length: 220, height: 41, diameter: 10, centerX: 20, centerY: 20 } as const
const presets = {
  '2D-1': { re: 20, maxSpeed: 0.3 },
  '2D-2': { re: 100, maxSpeed: 1.5 },
} as const

export type DfgCase = keyof typeof presets

/** physical 使用 SI 单位，dx 为米/格，dt 为秒/步。其余顶层量使用格子单位。 */
export function dfgParameters(caseId: DfgCase, diameter = 20, meanSpeed = 0.05) {
  if (caseId !== '2D-1' && caseId !== '2D-2') {
    throw new RangeError('Expected DFG 2D-1 or 2D-2')
  }
  const cellsPerCm = diameter / cm.diameter
  const nx = cm.length * cellsPerCm
  const ny = cm.height * cellsPerCm
  if (!Number.isSafeInteger(diameter) || diameter <= 0 || !Number.isInteger(cellsPerCm)
    || !Number.isSafeInteger(nx * ny)) {
    throw new RangeError('Diameter must be a positive multiple of 10 cells and yield a safe grid size')
  }
  if (!Number.isFinite(meanSpeed) || meanSpeed <= 0) {
    throw new RangeError('Expected a positive finite lattice mean speed')
  }

  const { re, maxSpeed } = presets[caseId]
  const physical = {
    length: cm.length / 100,
    height: cm.height / 100,
    diameter: cm.diameter / 100,
    centerX: cm.centerX / 100,
    centerY: cm.centerY / 100,
    density: 1,
    nu: 0.001,
    meanSpeed: 2 * maxSpeed / 3,
    maxSpeed,
  } as const
  const dx = physical.diameter / diameter
  const dt = dx * meanSpeed / physical.meanSpeed
  const nu = meanSpeed * diameter / re
  return {
    caseId, re, physical, nx, ny, diameter, meanSpeed,
    maxSpeed: 1.5 * meanSpeed, nu, dx, dt, rates: trtRates(nu),
  } as const
}

export type DfgParameters = ReturnType<typeof dfgParameters>

/** 第 0 行在底部。上下壁面位于 y = 0 和 y = ny，距最近格点均为半格。 */
export function inletSpeed({ ny, maxSpeed }: DfgParameters, row: number): number {
  if (!Number.isInteger(row) || row < 0 || row >= ny) {
    throw new RangeError('Expected an inlet row inside the grid')
  }
  const y = row + 0.5
  return 4 * maxSpeed * y * (ny - y) / (ny * ny)
}

/** 只标记圆柱内部格点，1 为固体，0 为流体。下标为 y * nx + x。 */
export function cylinderMask({ nx, ny, diameter }: DfgParameters): Uint8Array {
  const mask = new Uint8Array(nx * ny)
  const cellsPerCm = diameter / cm.diameter
  const cx = cm.centerX * cellsPerCm
  const cy = cm.centerY * cellsPerCm
  const radiusSquared = (diameter / 2) ** 2
  for (let y = 0; y < ny; y++) {
    const dySquared = (y + 0.5 - cy) ** 2
    for (let x = 0; x < nx; x++) {
      if ((x + 0.5 - cx) ** 2 + dySquared <= radiusSquared) mask[y * nx + x] = 1
    }
  }
  return mask
}
