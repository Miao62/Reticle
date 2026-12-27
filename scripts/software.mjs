import { spawnSync } from 'node:child_process'
const task = spawnSync(
  process.execPath,
  [
    'node_modules/@playwright/test/cli.js',
    'test',
    'optical.spec.ts',
    'showcase.spec.ts',
    'extension.spec.ts',
    'bench.spec.ts',
    'matter.spec.ts',
    'billiards.spec.ts'
  ],
  {
    stdio: 'inherit',
    env: { ...process.env, SOFTWARE: '1' }
  }
)
if (task.error) throw task.error
process.exitCode = task.status ?? 1
