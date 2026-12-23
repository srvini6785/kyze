import { copyFile, mkdir } from 'node:fs/promises'

const out = new URL('../dist/', import.meta.url)
await mkdir(out, { recursive: true })
for (const name of ['index.html', 'pages.js', 'app.js', 'service-images.js', 'theme.js', 'motion.js', 'orbit.js', 'orbit-worker.js', 'kyze-word.svg', 'crystal-poster.webp', 'team.js', 'style.css', 'fold.jpg', 'favicon.png']) {
  await copyFile(new URL('../web/' + name, import.meta.url), new URL(name, out))
}
for (const name of ['logo.png', 'simbolo.png']) {
  await copyFile(new URL('../' + name, import.meta.url), new URL(name, out))
}
