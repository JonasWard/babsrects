const path = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');

module.exports = (env, argv) => ({
  entry: path.resolve(__dirname, 'src/App.tsx'),
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: 'js/[name].[contenthash:8].js',
    chunkFilename: 'js/[name].[contenthash:8].js',
    clean: true,
  },
  resolve: { extensions: ['.tsx', '.ts', '.js'], alias: { '@': path.resolve(__dirname, 'src') } },
  devtool: argv.mode === 'production' ? false : 'eval-source-map',
  devServer: { port: 8080, hot: true },
  module: {
    rules: [
      { test: /\.tsx?$/, use: 'ts-loader', exclude: /node_modules/ },
      { test: /\.svg$/i, type: 'asset/resource', generator: { filename: 'img/[name].[contenthash:8][ext]' } },
      { test: /\.css$/i, use: ['style-loader', 'css-loader', '@tailwindcss/webpack'] },
    ],
  },
  plugins: [new HtmlWebpackPlugin({ template: path.resolve(__dirname, 'public/index.html') })],
  // Babylon is large by nature; the default 244 kB hint is only noise here
  performance: { hints: false },
  mode: argv.mode || 'development',
});
