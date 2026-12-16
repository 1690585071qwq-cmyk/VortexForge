import { Sandbox } from './sandbox.ts'

export interface Edits {
  reset?: boolean
  clear?: boolean
  re?: number
  strokes: Parameters<Sandbox['stroke']>[]
}
export type Frame = ReturnType<Sandbox['frame']>

const sandbox = new Sandbox()
self.onmessage = ({ data }: MessageEvent<Edits & { paused: boolean }>) => {
  if (data.reset) sandbox.reset()
  if (data.clear) sandbox.clear()
  if (data.re !== undefined) sandbox.setRe(data.re)
  for (const stroke of data.strokes) sandbox.stroke(...stroke)
  const frame = data.paused ? sandbox.frame(0) : sandbox.frame()
  self.postMessage(frame, { transfer: [frame.solid.buffer] })
}
