import { CS2, CX, CY, OPP, Q, equilibrium, moments } from './lattice.ts'
import { trtRates, type TrtRates } from './collision.ts'

export interface FlowOptions {
  nx: number
  ny: number
  nu: number
  /** Absent for periodic x. Otherwise a prescribed horizontal velocity for each inlet row. */
  inlet?: Float64Array
  /** At the pressure outlet, prescribe zero uy or copy it from the adjacent interior column. */
  outletUy?: 'zero' | 'extrapolate'
  solid?: Uint8Array
  initialVelocity?: (x: number, y: number) => [number, number]
}

/** Post-collision populations, indexed by 9 * (x + nx * y) + i. No external forcing. */
export class Flow {
  readonly nx: number
  readonly ny: number
  readonly rates: TrtRates
  private readonly inlet?: Float64Array
  private readonly outletUy: 'zero' | 'extrapolate'
  private readonly solid: Uint8Array
  private readonly source: Int32Array
  private readonly links: Int32Array
  private current: Float64Array
  private next: Float64Array
  steps = 0
  fx = 0
  fy = 0

  constructor({ nx, ny, nu, inlet, solid, initialVelocity, outletUy = 'zero' }: FlowOptions) {
    if (!Number.isInteger(nx) || !Number.isInteger(ny) || nx < 3 || ny < 2 || Q * nx * ny > 0x7fffffff)
      throw new RangeError('Expected a grid with nx >= 3, ny >= 2 and 32-bit population indices')
    if (solid && (solid.length !== nx * ny || solid.every(v => v !== 0)))
      throw new RangeError('Expected a grid-sized obstacle mask containing fluid')
    if (inlet && (inlet.length !== ny || inlet.some(u => !Number.isFinite(u) || Math.abs(u) >= Math.sqrt(CS2))))
      throw new RangeError('Expected a finite subsonic inlet profile, one velocity per row')
    this.nx = nx
    this.ny = ny
    this.rates = trtRates(nu)
    this.inlet = inlet?.slice()
    if (!['zero', 'extrapolate'].includes(outletUy) || (!inlet && outletUy !== 'zero'))
      throw new RangeError('Invalid pressure outlet')
    this.outletUy = outletUy
    this.solid = solid?.slice() ?? new Uint8Array(nx * ny)
    this.current = new Float64Array(Q * nx * ny)
    this.next = new Float64Array(this.current.length)
    this.source = new Int32Array(this.current.length)
    const links: number[] = []
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const k = y * nx + x
        if (this.solid[k]) {
          if (inlet && (x === 0 || x === nx - 1)) throw new RangeError('An open boundary must be fluid')
          if (outletUy === 'extrapolate' && x === nx - 2) throw new RangeError('Outlet needs a fluid neighbor')
          continue
        }
        const j = Q * k
        const [ux, uy] = initialVelocity?.(x, y) ?? [0, 0]
        equilibrium(1, ux, uy, this.current, j)
        // Pull once per link. A blocked link returns the local opposite population.
        // Missing open-boundary populations are overwritten by Zou/He below.
        for (let i = 1; i < Q; i++) {
          const sx = x - CX[i]!, sy = y - CY[i]!
          const from = sy * nx + (sx + nx) % nx
          const outside = sy < 0 || sy >= ny || (inlet && (sx < 0 || sx >= nx))
          const reflected = j + OPP[i]!
          this.source[j + i] = outside || this.solid[from] ? reflected : Q * from + i
          if (!outside && this.solid[from]) links.push(reflected)
        }
      }
    }
    this.links = Int32Array.from(links)
  }

  at(x: number, y: number) {
    const k = x + this.nx * y
    if (!Number.isInteger(x) || x < 0 || x >= this.nx || !Number.isInteger(y) || y < 0 || y >= this.ny || this.solid[k]) {
      throw new RangeError('Expected a fluid cell in the grid')
    }
    return moments(this.current, k * Q)
  }

  mass() {
    // Solid slots remain zero in both buffers.
    let sum = 0
    for (let j = 0; j < this.current.length; j++) sum += this.current[j]!
    return sum
  }

  /** Ramp the prescribed inlet from rest without changing its spatial profile. */
  step(inletScale = 1) {
    if (!(inletScale >= 0 && inletScale <= 1)) throw new RangeError('Expected an inlet scale in [0, 1]')
    const a = this.current, b = this.next, src = this.source
    const { nx, ny, inlet, solid } = this
    const { omegaPlus: even, omegaMinus: odd } = this.rates
    // Only links hitting the immersed obstacle contribute to its force.
    let fx = 0, fy = 0
    for (const j of this.links) {
      const i = j % Q
      fx += 2 * a[j]! * CX[i]!
      fy += 2 * a[j]! * CY[i]!
    }

    for (let y = 0; y < ny; y++) {
      for (let x = 0, k = nx * y; x < nx; x++, k++) {
        if (solid[k]) continue
        const j = Q * k
        const f0 = a[j]!, f2 = a[src[j + 2]!]!, f4 = a[src[j + 4]!]!
        let f1 = a[src[j + 1]!]!, f3 = a[src[j + 3]!]!
        let f5 = a[src[j + 5]!]!, f6 = a[src[j + 6]!]!
        let f7 = a[src[j + 7]!]!, f8 = a[src[j + 8]!]!

        // Zou/He. Wall-reflected known links
        // are already present at corner cells before reconstructing x links.
        if (inlet && x === 0) {
          const u = inlet[y]! * inletScale
          const jx = u * (f0 + f2 + f4 + 2 * (f3 + f6 + f7)) / (1 - u)
          f1 = f3 + (2 / 3) * jx
          f5 = f7 + 0.5 * (f4 - f2) + jx / 6
          f8 = f6 + 0.5 * (f2 - f4) + jx / 6
        } else if (inlet && x === nx - 1) {
          const jx = f0 + f2 + f4 + 2 * (f1 + f5 + f8) - 1 // rho_out = 1
          // Previous column has already advanced to this time level. TRT conserves momentum.
          const jy = this.outletUy === 'extrapolate' ? moments(b, j - Q).uy : 0
          f3 = f1 - (2 / 3) * jx
          f6 = f8 + 0.5 * (f4 - f2) - jx / 6 + jy / 2
          f7 = f5 + 0.5 * (f2 - f4) - jx / 6 - jy / 2
        }

        // The four pairs of collideTRT, unrolled to fuse pull and collision.
        // cu is (c_i · u) / cs². No per-cell allocations or intermediate grid.
        const rho = f0 + f1 + f2 + f3 + f4 + f5 + f6 + f7 + f8
        if (!(rho > 0 && Number.isFinite(rho))) {
          throw new RangeError(`Invalid density at (${x},${y}) on step ${this.steps + 1}`)
        }
        const scale = 3 / rho
        const cx = (f1 - f3 + f5 - f6 - f7 + f8) * scale
        const cy = (f2 - f4 + f5 + f6 - f7 - f8) * scale
        const base = 1 - (cx * cx + cy * cy) / 6
        if (!Number.isFinite(cx + cy) || !Number.isFinite(base)) {
          throw new RangeError(`Invalid velocity at (${x},${y}) on step ${this.steps + 1}`)
        }
        const axis = rho / 9, diagonal = rho / 36
        b[j] = f0 - even * (f0 - 4 * axis * base)
        let e = even * ((f1 + f3) * 0.5 - axis * (base + 0.5 * cx * cx))
        let o = odd * ((f1 - f3) * 0.5 - axis * cx)
        b[j + 1] = f1 - (e + o)
        b[j + 3] = f3 - (e - o)
        e = even * ((f2 + f4) * 0.5 - axis * (base + 0.5 * cy * cy))
        o = odd * ((f2 - f4) * 0.5 - axis * cy)
        b[j + 2] = f2 - (e + o)
        b[j + 4] = f4 - (e - o)
        const ne = cx + cy, nw = cy - cx
        e = even * ((f5 + f7) * 0.5 - diagonal * (base + 0.5 * ne * ne))
        o = odd * ((f5 - f7) * 0.5 - diagonal * ne)
        b[j + 5] = f5 - (e + o)
        b[j + 7] = f7 - (e - o)
        e = even * ((f6 + f8) * 0.5 - diagonal * (base + 0.5 * nw * nw))
        o = odd * ((f6 - f8) * 0.5 - diagonal * nw)
        b[j + 6] = f6 - (e + o)
        b[j + 8] = f8 - (e - o)
      }
    }
    this.current = b
    this.next = a
    this.fx = fx
    this.fy = fy
    this.steps++
  }
}
