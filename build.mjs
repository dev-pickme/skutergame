import { build } from 'esbuild'
import { cp, copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'

await mkdir('dist', { recursive: true })
await cp('site', 'dist/site', { recursive: true })
await copyFile('public/logo-icon.png', 'dist/site/media/logo-icon.png')
await copyFile('public/logo-wordmark.png', 'dist/site/media/logo-wordmark.png')
for (const face of ['400-normal', '600-normal', '700-normal', '900-italic']) {
  await copyFile('node_modules/@fontsource/barlow/files/barlow-latin-' + face + '.woff2', 'dist/site/media/' + face + '.woff2')
}
for (const face of ['700-italic', '900-italic']) {
  await copyFile('node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-' + face + '.woff2', 'dist/site/media/condensed-' + face + '.woff2')
}
await copyFile('node_modules/@fontsource/barlow/LICENSE', 'dist/site/media/barlow-license.txt')
await copyFile('node_modules/@fontsource/barlow-condensed/LICENSE', 'dist/site/media/barlow-condensed-license.txt')
await cp('public', 'dist', { recursive: true })
await copyFile('index.html', 'dist/index.html')
await mkdir('dist/licenses', { recursive: true })
for (const name of ['three', 'lucide', '@fontsource/barlow', '@fontsource/barlow-condensed']) {
  await copyFile('node_modules/' + name + '/LICENSE', 'dist/licenses/' + name.split('/').pop() + '.txt')
}
const decorations = (await readdir('public')).filter(name => /^arena-[AB]\.glb$/.test(name))
await build({
  define: { __ARENA_MODELS__: JSON.stringify(decorations) },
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
  for (const name of ['racer.glb', 'scooter.glb', ...decorations]) images['./' + name] = await encode(name, 'model/gltf-binary')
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
    .replaceAll('./logo-icon.png', await encode('logo-icon.png', 'image/png'))
    .replaceAll('./logo-wordmark.png', await encode('logo-wordmark.png', 'image/png'))
    .replaceAll('./logo-stack.png', await encode('logo-stack.png', 'image/png'))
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
  await writeFile('Skuterran.html', html)
}
