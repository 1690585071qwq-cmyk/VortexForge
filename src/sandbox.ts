import { Flow, type FlowOptions } from './solver/flow.ts'
import { vorticitySnapshot } from './solver/vorticity.ts'

/** Qualitative lattice units. Re and vorticity keep the original reference D, even after erasing the cylinder. */
export const SANDBOX = {
  nx: 160, ny: 64, diameter: 12, meanSpeed: 0.06,
  minRe: 20, maxRe: 500, defaultRe: 150, radius: 3,
} as const

const { nx, ny, diameter, meanSpeed, minRe, maxRe, defaultRe } = SANDBOX
const inlet = Float64Array.from({ length: ny }, (_, y) =>
  6 * meanSpeed * (y + 0.5) * (ny - y - 0.5) / (ny * ny))

function cylinder() {
  // Offset by one cell to break reflection symmetry.
  return Uint8Array.from({ length: nx * ny }, (_, k) =>
    Number((k % nx + 0.5 - 32) ** 2 + (Math.floor(k / nx) + 0.5 - 31) ** 2 <= (diameter / 2) ** 2))
}

/** The same simulation and frame checks run in the browser and the Node stress test. */
export class Sandbox {
  private readonly createFlow: (options: FlowOptions) => Flow
  private solid: Uint8Array = cylinder()
  private edits?: Uint8Array
  private re: number = defaultRe
  private flow: Flow
  private recoveries = 0
  private lastRecovery: string | null = null

  constructor(createFlow: (options: FlowOptions) => Flow = options => new Flow(options)) {
    this.createFlow = createFlow
    this.flow = this.build(this.solid)
  }

  private build(solid: Uint8Array, previous?: Flow) {
    return this.createFlow({
      nx, ny, solid, nu: meanSpeed * diameter / this.re, inlet, outletUy: 'extrapolate',
      initialVelocity: (x, y) => {
        if (!previous) return [inlet[y]!, 0]
        if (this.solid[x + y * nx]) return [0, 0]
        const { ux, uy } = previous.at(x, y)
        return [ux, uy]
      },
    })
  }

  setRe(re: number) {
    if (!Number.isFinite(re) || re < minRe || re > maxRe) throw new RangeError('Re outside sandbox range')
    if (this.re === re) return
    this.re = re
    this.edits ??= this.solid.slice()
  }

  /** Bottom-left origin. Rasterize the whole swept disk, including between sparse pointer events. */
  stroke(x0: number, y0: number, x1: number, y1: number, mode: 'draw' | 'erase', radius: number = SANDBOX.radius) {
    if (![x0, y0, x1, y1, radius].every(Number.isFinite) || radius < 1 || radius > 8 ||
      (mode !== 'draw' && mode !== 'erase')) throw new RangeError('Invalid sandbox stroke')
    // Keep the inlet, pressure outlet and their neighboring columns open.
    const left = Math.max(2, Math.ceil(Math.min(x0, x1) - radius))
    const right = Math.min(nx - 3, Math.floor(Math.max(x0, x1) + radius))
    const bottom = Math.max(0, Math.ceil(Math.min(y0, y1) - radius))
    const top = Math.min(ny - 1, Math.floor(Math.max(y0, y1) + radius))
    const dx = x1 - x0, dy = y1 - y0, length2 = dx * dx + dy * dy
    const value = mode === 'draw' ? 1 : 0
    for (let y = bottom; y <= top; y++) {
      for (let x = left; x <= right; x++) {
        const t = length2 ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / length2)) : 0
        const k = x + nx * y
        if ((x - x0 - t * dx) ** 2 + (y - y0 - t * dy) ** 2 <= radius ** 2 &&
          (this.edits ?? this.solid)[k] !== value) {
          this.edits ??= this.solid.slice()
          this.edits[k] = value
        }
      }
    }
  }

  clear() {
    this.edits = new Uint8Array(nx * ny)
  }

  reset() {
    this.re = defaultRe
    this.solid = cylinder()
    this.edits = undefined
    this.lastRecovery = null
    this.flow = this.build(this.solid)
  }

  private snapshot() {
    const { values } = vorticitySnapshot(this.flow, this.solid, diameter, meanSpeed)
    return {
      nx, ny, values, solid: this.solid.slice(), re: this.re,
      tauPlus: this.flow.rates.tauPlus, steps: this.flow.steps,
      recoveries: this.recoveries, lastRecovery: this.lastRecovery,
    }
  }

  /** Zero steps applies pending edits while paused. At most one recovery attempt per frame. */
  frame(steps = 8) {
    if (!Number.isInteger(steps) || steps < 0 || steps > 20) throw new RangeError('Expected 0–20 sandbox steps')
    try {
      if (this.edits) {
        // Rebuild links once per frame and carry the velocity of cells that remained fluid.
        this.flow = this.build(this.edits, this.flow)
        this.solid = this.edits
        this.edits = undefined
      }
      for (let i = 0; i < steps; i++) this.flow.step()
      return this.snapshot()
    } catch (error) {
      // Surface unrelated API or programming errors to the caller.
      if (!(error instanceof RangeError) ||
        !/^(Invalid (density|velocity) at|Non-positive or non-finite cell density|Non-finite (velocity|vorticity) at|Expected positive finite density and finite velocity)/.test(error.message)) throw error
      this.reset()
      this.recoveries++
      this.lastRecovery = error.message
      return this.snapshot()
    }
  }
}
