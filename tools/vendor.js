// Copia MapLibre GL JS dentro gli asset dell'app (nessun CDN a runtime).
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'node_modules', 'maplibre-gl');
const dst = path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'www', 'vendor');
fs.mkdirSync(dst, { recursive: true });
for (const f of ['dist/maplibre-gl.js', 'dist/maplibre-gl.css', 'LICENSE.txt']) {
  fs.copyFileSync(path.join(src, f), path.join(dst, path.basename(f)));
}
