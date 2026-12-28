import { build } from 'esbuild'
import { cp, copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'

await mkdir('dist', { recursive: true })
await cp('public', 'dist', { recursive: true })
await copyFile('index.html', 'dist/index.html')
await mkdir('dist/licenses', { recursive: true })
for (const name of ['three', 'lucide', '@fontsource/barlow', '@fontsource/barlow-condensed']) {
  await copyFile('node_modules/' + name + '/LICENSE', 'dist/licenses/' + name.split('/').pop() + '.txt')
}
await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  outdir: 'dist',
  minify: true,
  sourcemap: false,
  loader: { '.woff2': 'file' },
  assetNames: 'fonts/[name]',
})
if (process.argv.includes('--offline')) {
  const encode = async (name, type) =>
    'data:' + type + ';base64,' + (await readFile('dist/' + name)).toString('base64')
  const images = {}
  for (const name of await readdir('public')) {
    if (/\.(jpg|hdr|mp3)$/.test(name))
      images['./' + name] = await encode(
        name,
        name.endsWith('.hdr') ? 'application/octet-stream' : name.endsWith('.mp3') ? 'audio/mpeg' : 'image/jpeg',
      )
  }
  let css = await readFile('dist/main.css', 'utf8')
  for (const name of await readdir('dist/fonts')) {
    css = css.replaceAll('./fonts/' + name, await encode('fonts/' + name, 'font/woff2'))
  }
  const source = await readFile('dist/main.js', 'utf8')
  const notices = await Promise.all(
    (await readdir('dist/licenses')).map((name) => readFile('dist/licenses/' + name, 'utf8')),
  )
  const html = (await readFile('index.html', 'utf8'))
    .replaceAll('./kilat.svg', await encode('kilat.svg', 'image/svg+xml'))
    .replace('<link rel="stylesheet" href="./main.css">', () => '<style>' + css + '</style>')
    .replace(
      '<script type="module" src="./main.js"></script>',
      () =>
        '<script type="application/json" id="assets">' +
        JSON.stringify(images) +
        '</script>' +
        '<script type="module">' +
        source.replaceAll('</script', '<\\/script') +
        '</script>' +
        '<!-- ' +
        notices.join('\n').replaceAll('--', '—') +
        ' -->',
    )
  await writeFile('Sirkuit Kilat.html', html)
}
