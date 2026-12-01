const webpack = require('webpack');
const { merge } = require('webpack-merge');
const common = require('./webpack.common.js');
const RegenerateContentPlugin = require('./scripts/regenerate-content-webpack-plugin.js');
const RegenerateStylesPlugin = require('./scripts/regenerate-styles-webpack-plugin.js');

module.exports = merge(common, {
  mode: 'development',
  devtool: 'inline-source-map',
  devServer: {
    liveReload: true,
    hot: true,
    open: true,
    static: ['./'],
  },
  plugins: [
    // dev server serves index.html from the project root, same level as
    // Content/, so no "../" is needed here (unlike the prod build).
    new webpack.DefinePlugin({
      __CONTENT_BASE__: JSON.stringify('Content'),
    }),
    // Re-runs generate-resources.js/generate-chapters.js before every
    // (re)compile, so the watchFiles trigger above actually results in
    // fresh content instead of just recompiling the same stale generated
    // files.
    new RegenerateContentPlugin(),
    new RegenerateStylesPlugin(),
  ],
});
