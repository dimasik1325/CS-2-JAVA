import * as esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';

const watch = process.argv.includes('--watch');
const dev = process.argv.includes('--dev');

const ctx = await esbuild.context({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  outfile: 'dist/bundle.js',
  loader: { '.glb': 'binary' },
  minify: !dev,
  sourcemap: dev ? 'inline' : false,
  define: { 'process.env.NODE_ENV': dev ? '"development"' : '"production"' },
  logLevel: 'info',
  target: ['es2022'],
});

if (watch) {
  await ctx.watch();
  console.log('watching...');
} else {
  await ctx.rebuild();
  await ctx.dispose();
  // copy index.html
  fs.copyFileSync('index.html', 'dist/index.html');
  const size = fs.statSync('dist/bundle.js').size;
  console.log(`dist/bundle.js: ${(size / 1024 / 1024).toFixed(2)} MB`);
}
