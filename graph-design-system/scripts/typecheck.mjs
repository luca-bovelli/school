import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import crypto from 'node:crypto'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const modules = process.env.GRAPH_DS_MODULE_ROOT || path.join(root, 'node_modules')
const require = createRequire(path.join(modules, '..', 'package.json'))
const ts = require('typescript')
await fs.mkdir(path.join(root, 'preview', 'qa'), { recursive: true })
const records = []
function check(name, ok, detail) {
  records.push({name, pass: !!ok, detail})
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' ' + JSON.stringify(detail) : ''))
}
async function walk(dir) {
  let result = []
  for (const entry of await fs.readdir(dir, {withFileTypes:true})) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) result.push(...await walk(full))
    else if (/\.tsx?$/.test(entry.name)) result.push(full)
  }
  return result
}
const program = ts.createProgram(await walk(path.join(root,'src')), {
  noEmit:true, strict:true, skipLibCheck:true, target:ts.ScriptTarget.ES2022,
  module:ts.ModuleKind.ESNext, moduleResolution:ts.ModuleResolutionKind.Bundler,
  jsx:ts.JsxEmit.ReactJSX, allowSyntheticDefaultImports:true, baseUrl:root,
  typeRoots:[path.join(modules,'@types')], types:['react','react-dom'],
  paths:{
    react:[path.join(modules,'@types/react/index.d.ts')],
    'react/*':[path.join(modules,'@types/react/*')],
    'react-dom':[path.join(modules,'@types/react-dom/index.d.ts')],
    'react-dom/*':[path.join(modules,'@types/react-dom/*')],
    'motion/*':[path.join(modules,'motion/*')],
    'lucide-react':[path.join(modules,'lucide-react')],
  },
})
const diagnostics = ts.getPreEmitDiagnostics(program)
check('TypeScript strict check', diagnostics.length === 0, diagnostics.map(d=>(d.file ? d.file.fileName+':'+(d.file.getLineAndCharacterOfPosition(d.start||0).line+1)+' ' : '')+ts.flattenDiagnosticMessageText(d.messageText,' ')))

if(diagnostics.length)process.exitCode=1
