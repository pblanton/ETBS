// Compiles css/style.scss (Bootstrap + this app's theme/overrides) to
// css/style.css, the plain stylesheet index.html links to. Run automatically
// before `npm start` / `npm run build` (see package.json "pre*" scripts).
const fs = require('fs');
const path = require('path');
const sass = require('sass');

const PROJECT_ROOT = path.join(__dirname, '..');
const SCSS_FILE = path.join(PROJECT_ROOT, 'css', 'style.scss');
const OUTPUT_FILE = path.join(PROJECT_ROOT, 'css', 'style.css');

const result = sass.compile(SCSS_FILE, {
  loadPaths: [path.join(PROJECT_ROOT, 'node_modules')],
  style: 'compressed',
  // Bootstrap's own .scss still uses color functions this Dart Sass version
  // deprecates; quietDeps limits warnings to this app's own style.scss.
  quietDeps: true,
  // Bootstrap 5.3 still ships as @import-based partials, not the newer @use
  // module system — silence the resulting warning until Bootstrap migrates.
  silenceDeprecations: ['import'],
});

// Only write if the content actually changed — see the matching comment in
// generate-resources.js for why: an unconditional write would make
// webpack's dev server regenerate, see its own output as "changed", and
// recompile forever.
if (!fs.existsSync(OUTPUT_FILE) || fs.readFileSync(OUTPUT_FILE, 'utf8') !== result.css) {
  fs.writeFileSync(OUTPUT_FILE, result.css);
  console.log(`generate-styles: compiled css/style.scss -> ${path.relative(process.cwd(), OUTPUT_FILE)}`);
}
