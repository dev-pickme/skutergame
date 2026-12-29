import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const temp = mkdtempSync(join(tmpdir(), 'skuter-test-'))
try {
  const dir = join(temp, 'blender')
  mkdirSync(dir)
  mkdirSync(join(temp, 'public'))
  for (const file of ['mcp.mjs', 'scene.py'])
    copyFileSync(new URL(file, import.meta.url), join(dir, file))
  execFileSync(process.env.BLENDER_EXE || 'D:/Blender/blender.exe', [
    '-b', '--factory-startup', '--python-exit-code', '1', '--python-expr',
    'import bpy,sys; bpy.ops.wm.save_as_mainfile(filepath=sys.argv[-1])',
    '--', join(dir, 'arena-A.blend'),
  ])
  const input = [
    ['initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } }],
    ['notifications/initialized'], ['tools/list'], ['tools/call', { name: 'blender_info' }],
    ['tools/call', { name: 'blender_inspect', arguments: { arena: 'A' } }],
    ['tools/call', { name: 'blender_export', arguments: { arena: 'A' } }],
    ['tools/call', { name: 'blender_export', arguments: { arena: '../B' } }],
  ].map(([method, params], id) => JSON.stringify({ jsonrpc: '2.0', id: id === 1 ? undefined : id, method, params }))
  const replies = execFileSync(process.execPath, [join(dir, 'mcp.mjs')], {
    input: input.join('\n') + '\n', encoding: 'utf8',
  }).trim().split('\n').map(line => JSON.parse(line))
  console.log(JSON.stringify(replies))
  assert.equal(replies[0].result.protocolVersion, '2025-06-18')
  assert.equal(replies[1].result.tools.length, 3)
  assert.match(replies[2].result.content[0].text, /^Blender /)
  assert.equal(JSON.parse(replies[3].result.content[0].text).visible_meshes, 1)
  assert.equal(replies[4].result.isError, undefined)
  assert.equal(replies[5].error.code, -32602)
  const glb = readFileSync(join(temp, 'public', 'arena-A.glb'))
  assert.equal(glb.toString('ascii', 0, 4), 'glTF')
  assert.equal(JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12))).meshes.length, 1)
} finally {
  rmSync(temp, { recursive: true, force: true })
}
