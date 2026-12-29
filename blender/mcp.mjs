import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { mkdtemp, rm, rename, lstat } from 'node:fs/promises'

const dir = fileURLToPath(new URL('.', import.meta.url))
const blender = process.env.BLENDER_EXE || 'D:/Blender/blender.exe'
const tools = Object.entries({
  blender_info: 'Check Blender installation and version.',
  blender_inspect: 'List objects in saved blender/arena-A.blend or arena-B.blend.',
  blender_export: 'Replace public/arena-A.glb or arena-B.glb with visible meshes from the corresponding saved Blender scene.',
}).map(([name, description]) => ({
  name, description,
  inputSchema: name === 'blender_info' ? { type: 'object', properties: {}, additionalProperties: false } : {
    type: 'object', properties: { arena: { type: 'string', enum: ['A', 'B'] } },
    required: ['arena'], additionalProperties: false,
  },
}))

async function run(name, arena) {
  const options = { timeout: 120000, maxBuffer: 8 * 1024 * 1024, windowsHide: true }
  if (name === 'blender_info') {
    const { stdout } = await promisify(execFile)(blender, ['--version'], options)
    return stdout.split(/\r?\n/)[0]
  }
  const base = 'arena-' + arena
  const source = join(dir, base + '.blend')
  if (!(await lstat(source)).isFile()) throw Error('Expected a regular .blend file')
  const temp = await mkdtemp(join(dir, '.export-'))
  try {
    const output = join(temp, base + '.glb')
    const { stdout } = await promisify(execFile)(blender, [
      '--background', '--factory-startup', '--disable-autoexec', source,
      '--python-exit-code', '1', '--python', join(dir, 'scene.py'), '--', name, output,
    ], options)
    const line = stdout.split(/\r?\n/).find(s => s.startsWith('SKUTER_RESULT '))
    if (!line) throw Error('No result from Blender')
    const result = JSON.parse(line.slice('SKUTER_RESULT '.length))
    if (name === 'blender_export') {
      await rename(output, join(dir, '..', 'public', base + '.glb'))
      result.asset = 'public/' + base + '.glb'
    }
    return JSON.stringify(result)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

async function handle({ method, params = {} }) {
  if (method === 'initialize') {
    const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
    return { protocolVersion: versions.includes(params.protocolVersion) ? params.protocolVersion : versions[0],
      capabilities: { tools: {} }, serverInfo: { name: 'skutergame-blender', version: '1.0.0' } }
  }
  if (method === 'ping') return {}
  if (method === 'tools/list') return { tools }
  if (method !== 'tools/call') throw { code: -32601, message: 'Unknown method' }
  const { name, arguments: args = {} } = params
  if (!tools.some(t => t.name === name) || !args || typeof args !== 'object' || Array.isArray(args) ||
      (name === 'blender_info' ? Object.keys(args).length : Object.keys(args).length !== 1 || !['A','B'].includes(args.arena)))
    throw { code: -32602, message: 'Invalid tool or arguments' }
  try {
    return { content: [{ type: 'text', text: await run(name, args.arena) }] }
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: (error.message + '\n' + (error.stdout || '')).slice(-2000) }] }
  }
}

for await (const line of createInterface({ input: process.stdin })) {
  let request
  try {
    request = JSON.parse(line)
    if (request?.jsonrpc !== '2.0' || typeof request.method !== 'string')
      throw { code: -32600, message: 'Invalid request' }
    if (request.id === undefined) continue
    const result = await handle(request)
    console.log(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }))
  } catch (error) {
    const code = error instanceof SyntaxError ? -32700 : error.code || -32603
    console.log(JSON.stringify({ jsonrpc: '2.0', id: request?.id ?? null, error: { code, message: error.message } }))
  }
}
