// css/style.scss isn't part of webpack's module graph — it's compiled by a
// plain Node script, not imported — so webpack has no way to know
// index.html's <link> depends on it. This plugin mirrors
// RegenerateContentPlugin: recompiles it before every (re)compile, and
// watches css/ directly with chokidar so editing the .scss while `npm start`
// is running triggers a live-reloaded rebuild. style.css itself is excluded
// from the watch since generate-styles.js writing it is the compile's own
// output, not a new edit to react to.
const path = require('path');
const { execFileSync } = require('child_process');

const PROJECT_ROOT = path.join(__dirname, '..');
const CSS_DIR = path.join(PROJECT_ROOT, 'css');

function regenerateStyles() {
  execFileSync(process.execPath, [path.join(__dirname, 'generate-styles.js')], { cwd: PROJECT_ROOT, stdio: 'inherit' });
}

class RegenerateStylesPlugin {
  apply(compiler) {
    compiler.hooks.watchRun.tapAsync('RegenerateStylesPlugin', (_compiler, callback) => {
      regenerateStyles();
      callback();
    });

    // eslint-disable-next-line global-require
    const chokidar = require('chokidar');
    const watcher = chokidar.watch(CSS_DIR, { ignoreInitial: true, ignored: /style\.css$/ });
    watcher.on('all', () => {
      if (compiler.watching) {
        compiler.watching.invalidate();
      }
    });
  }
}

module.exports = RegenerateStylesPlugin;
