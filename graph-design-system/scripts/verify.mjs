import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const directory = path.dirname(fileURLToPath(import.meta.url))
for (const script of [
  'typecheck.mjs',
  'verify-model.mjs',
  'verify-notebook.mjs',
  'verify-gallery.mjs',
]) {
  const exitCode = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(directory, script)], {
      env: process.env,
      stdio: 'inherit',
      windowsHide: true,
    })
    child.on('error', reject)
    child.on('exit', resolve)
  })
  if (exitCode) {
    process.exitCode = exitCode
    break
  }
}
