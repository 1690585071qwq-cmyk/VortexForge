import { runT0 } from '../src/solver/self-check.ts'

const checks = runT0()
console.log(JSON.stringify(checks, null, 2))
if (!checks.every(check => check.passed)) process.exitCode = 1
