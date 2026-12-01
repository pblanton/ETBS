const webpack = require('webpack');
const { merge } = require('webpack-merge');
const common = require('./webpack.common.js');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const CopyPlugin = require('copy-webpack-plugin');

module.exports = merge(common, {
  mode: 'production',
  // This app ships on a flash drive and is loaded from disk, not a network
  // — the Bible verse index baked into app.js pushes it past webpack's
  // default (network-oriented) size budget, which isn't a real constraint
  // here.
  performance: {
    hints: false,
  },
  plugins: [
    new HtmlWebpackPlugin({
      template: './index.html',
      inject: false,
    }),
    new CopyPlugin({
      patterns: [
        { from: 'img', to: 'img' },
        { from: 'css/style.css', to: 'css/style.css' },
        { from: 'js/vendor', to: 'js/vendor' },
        { from: 'icon.svg', to: 'icon.svg' },
        { from: 'favicon.ico', to: 'favicon.ico' },
        { from: 'robots.txt', to: 'robots.txt' },
        { from: 'icon.png', to: 'icon.png' },
        { from: 'site.webmanifest', to: 'site.webmanifest' },
      ],
    }),
    // dist/index.html is served one directory deeper than Content/, which
    // is never copied into dist (it's several GB of video/PDF files that
    // the browser should only ever load on demand, not on every rebuild).
    new webpack.DefinePlugin({
      __CONTENT_BASE__: JSON.stringify('../Content'),
    }),
  ],
});
