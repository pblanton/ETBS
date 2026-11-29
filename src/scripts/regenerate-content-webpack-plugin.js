// Content/ (chapters and library files) isn't part of webpack's module
// graph — it's read by plain Node scripts, not imported — so webpack has no
// way to know app.js depends on it. This plugin:
//   1. Re-runs the generator scripts before every (re)compile, so whatever
//      triggered this compile picks up fresh content.
//   2. Watches Content/ directly with chokidar and calls
//      compiler.watching.invalidate() on any change — the actual webpack
//      API for "an external dependency changed, please recompile". (A
//      devServer.watchFiles entry looked like the obvious tool for this,
//      but its chokidar watcher only ever sends a browser "static-changed"
//      live-reload message — it never touches the compiler's own watcher,
//      so it can't trigger step 1 at all.)
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const PROJECT_ROOT = path.join(__dirname, '..');
const CONTENT_DIR = path.join(PROJECT_ROOT, 'Content');

function regenerateContent() {
  execFileSync(process.execPath, [path.join(__dirname, 'generate-resources.js')], { cwd: PROJECT_ROOT, stdio: 'inherit' });
  execFileSync(process.execPath, [path.join(__dirname, 'generate-chapters.js')], { cwd: PROJECT_ROOT, stdio: 'inherit' });
}

class RegenerateContentPlugin {
  apply(compiler) {
    compiler.hooks.watchRun.tapAsync('RegenerateContentPlugin', (_compiler, callback) => {
      regenerateContent();
      callback();
    });

    if (fs.existsSync(CONTENT_DIR)) {
      // eslint-disable-next-line global-require
      const chokidar = require('chokidar');
      const watcher = chokidar.watch(CONTENT_DIR, { ignoreInitial: true });
      watcher.on('all', () => {
        if (compiler.watching) {
          compiler.watching.invalidate();
        }
      });
    }
  }
}

module.exports = RegenerateContentPlugin;
