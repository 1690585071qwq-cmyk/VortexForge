import { collideTRT, trtRates } from './collision.ts'
import { CS2, CX, CY, OPP, Q, WEIGHTS, equilibrium, moments } from './lattice.ts'

export interface Check {
  id: string
  label: string
  method: string
  residual: number | null
  tolerance: number
  passed: boolean
  error?: string
}

// 上限仅用于量级为 1 的 Float64 单格运算，不能外推到流场或基准误差。
const eps = 32 * Number.EPSILON

function check(id: string, label: string, method: string, tolerance: number, measure: () => number): Check {
  const base = { id, label, method, tolerance }
  try {
    const residual = measure()
    if (!Number.isFinite(residual)) throw new Error('计算出现非有限值')
    return { ...base, residual, passed: residual <= tolerance }
  } catch (error) {
    return { ...base, residual: null, passed: false, error: String(error) }
  }
}

function weightedMoment(xOrder: number, yOrder: number) {
  return WEIGHTS.reduce<number>((sum, w, i) => sum + w * CX[i]! ** xOrder * CY[i]! ** yOrder, 0)
}

export function runT0(): Check[] {
  const rho = 1.13, ux = 0.042, uy = -0.019
  const nu = 0.05
  return [
    check('weights', '权重归一化', '将各方向权重乘以 36，逐项核对整数 16、4、1，再检查总和是否为 36。', 0, () => {
      const scaled = WEIGHTS.map(w => w * 36)
      return Math.max(
        Math.abs(scaled.reduce((a, b) => a + b, 0) - 36),
        ...scaled.map((n, i) => Math.abs(n - (i === 0 ? 16 : i <= 4 ? 4 : 1))),
      )
    }),
    check('opposite', '反向索引', '检查 9 个不同的速度向量。每个方向与其反向之和为零，反向两次回到原方向。', 0, () => {
      const unique = new Set(CX.map((x, i) => [x, CY[i]].join(',')))
      let error = Math.max(Math.abs(Q - 9), Math.abs(unique.size - 9))
      for (let i = 0; i < Q; i++) {
        const j = OPP[i]!
        error = Math.max(error, Math.abs(OPP[j]! - i), Math.abs(CX[i]! + CX[j]!), Math.abs(CY[i]! + CY[j]!))
      }
      return error
    }),
    check('isotropy', '格子各向同性', '检查零至四阶加权矩。零阶为 1，任一坐标的幂次为奇数时该矩为零。x²、y²、x⁴、y⁴ 的加权矩为 1/3，x²y² 的加权矩为 1/9。', eps, () => {
      let error = Math.abs(CS2 - 1 / 3)
      for (let a = 0; a <= 4; a++) {
        for (let b = 0; a + b <= 4; b++) {
          const target = a % 2 || b % 2 ? 0 : (a ? 1 / 3 : 1) * (b ? 1 / 3 : 1)
          error = Math.max(error, Math.abs(weightedMoment(a, b) - target))
        }
      }
      return error
    }),
    check('equilibrium', '平衡态矩恢复', '由密度 1.13 和速度 (0.042, −0.019) 构造平衡分布，再从九个分量恢复密度和速度。', eps, () => {
      const m = moments(equilibrium(rho, ux, uy))
      return Math.max(Math.abs(m.rho - rho), Math.abs(m.ux - ux), Math.abs(m.uy - uy))
    }),
    check('relaxation', 'TRT 松弛参数', '取格子黏度 ν = 0.05，检查 τ⁺ = 0.65、τ⁻ = 1.75 和 (τ⁺ − ½)(τ⁻ − ½) = 3/16。', eps, () => {
      const { tauPlus, tauMinus } = trtRates(nu)
      return Math.max(Math.abs(tauPlus - 0.65), Math.abs(tauMinus - 1.75),
        Math.abs((tauPlus - 0.5) * (tauMinus - 0.5) - 3 / 16))
    }),
    check('collision', '碰撞前后质量与动量', '扰动平衡分布的东向和西南向分量，执行一次 TRT 碰撞，比较总质量及 x、y 方向动量。', eps, () => {
      const f = equilibrium(rho, ux, uy)
      f[1] = f[1]! + 0.003
      f[7] = f[7]! - 0.001
      const a = moments(f)
      collideTRT(f, trtRates(nu))
      const b = moments(f)
      return Math.max(Math.abs(a.rho - b.rho), Math.abs(a.rho * a.ux - b.rho * b.ux),
        Math.abs(a.rho * a.uy - b.rho * b.uy))
    }),
  ]
}
