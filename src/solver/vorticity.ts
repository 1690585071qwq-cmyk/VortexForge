import type { Flow } from './flow.ts'

/**
 * 在同一时刻读取流体格点的格子速度，返回无量纲涡量。x 向右、y 向上，
 * 正值表示逆时针旋转。values[x + nx * y] 从最底行开始，不做色阶裁剪。
 */
export function vorticitySnapshot(
  flow: Pick<Flow, 'nx' | 'ny' | 'at'>,
  solid: Uint8Array,
  diameter: number,
  meanSpeed: number,
) {
  const { nx, ny } = flow
  const size = nx * ny
  if (!Number.isInteger(nx) || nx < 1 || !Number.isInteger(ny) || ny < 1 || solid.length !== size) {
    throw new RangeError('Expected a positive grid size and matching solid mask')
  }
  const scale = diameter / meanSpeed
  if (!(diameter > 0 && meanSpeed > 0 && scale > 0 && Number.isFinite(scale))) {
    throw new RangeError('Expected a positive finite vorticity scale D/U')
  }

  const ux = new Float64Array(size)
  const uy = new Float64Array(size)
  for (let k = 0; k < size; k++) {
    if (solid[k]) continue
    const v = flow.at(k % nx, Math.floor(k / nx))
    if (!Number.isFinite(v.ux) || !Number.isFinite(v.uy)) {
      throw new RangeError(`Non-finite velocity at index ${k}`)
    }
    ux[k] = v.ux
    uy[k] = v.uy
  }

  const values = new Array<number | null>(size).fill(null)
  let unresolvedFluidCells = 0
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      const k = x + nx * y
      if (solid[k]) continue
      // 格距为 1。两侧均有流体时用二阶中心差分，否则退到一阶单边差分。
      // 不跨过固体取样，也不把边界外的速度假设为零。
      const left = x > 0 && !solid[k - 1] ? k - 1 : k
      const right = x + 1 < nx && !solid[k + 1] ? k + 1 : k
      const bottom = y > 0 && !solid[k - nx] ? k - nx : k
      const top = y + 1 < ny && !solid[k + nx] ? k + nx : k
      if (right === left || top === bottom) {
        // 某方向无可用邻居，无法计算涡量，和固体一样保留 null。
        unresolvedFluidCells++
        continue
      }
      const duyDx = (uy[right]! - uy[left]!) / (right - left)
      const duxDy = (ux[top]! - ux[bottom]!) / ((top - bottom) / nx)
      const vorticity = (duyDx - duxDy) * scale
      if (!Number.isFinite(vorticity)) throw new RangeError(`Non-finite vorticity at index ${k}`)
      values[k] = vorticity
    }
  }
  return {
    nx, ny, values, diameter, meanSpeed, unresolvedFluidCells,
    order: 'row-major-bottom-up',
    quantity: '(duy/dx - dux/dy) * D/U',
    difference: 'centered, one-sided at fluid boundaries',
  }
}
