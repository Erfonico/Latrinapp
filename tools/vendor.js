// Copia MapLibre GL JS dentro gli asset dell'app (nessun CDN a runtime).
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'node_modules', 'maplibre-gl');
const dst = path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'www', 'vendor');
fs.mkdirSync(dst, { recursive: true });
for (const f of ['dist/maplibre-gl.js', 'dist/maplibre-gl.css', 'LICENSE.txt']) {
  fs.copyFileSync(path.join(src, f), path.join(dst, path.basename(f)));
}

// Orari di OpenStreetMap: opening_hours.js e la sua dipendenza SunCalc.
const lib = (...p) => path.join(__dirname, '..', 'node_modules', ...p);
fs.copyFileSync(lib('opening_hours', 'build', 'opening_hours.js'), path.join(dst, 'opening_hours.js'));
fs.copyFileSync(lib('opening_hours', 'LICENSES', 'LGPL-3.0-only.txt'), path.join(dst, 'opening_hours-LICENSE.txt'));
fs.copyFileSync(lib('suncalc', 'LICENSE'), path.join(dst, 'suncalc-LICENSE.txt'));
// SunCalc è un modulo CommonJS: lo si avvolge per usarlo nella pagina.
fs.writeFileSync(path.join(dst, 'suncalc.js'), '(function () { var module = { exports: {} }, exports = module.exports;\n' +
  fs.readFileSync(lib('suncalc', 'suncalc.cjs'), 'utf8') + '\nwindow.SunCalc = module.exports; })();\n');
