import { runT0 } from './solver/self-check.ts'

self.onmessage = () => self.postMessage(runT0())
