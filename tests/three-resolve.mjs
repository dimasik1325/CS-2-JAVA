// Хук разрешения модулей: 'three' и 'three/addons/*' → src/lib/three/...
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const threeMain = pathToFileURL(path.join(root, 'src/lib/three/build/three.module.js')).href;
const addons = pathToFileURL(path.join(root, 'src/lib/three/examples/jsm/')).href;

export async function resolve(specifier, context, next) {
  if (specifier === 'three') return { url: threeMain, shortCircuit: true };
  if (specifier.startsWith('three/addons/'))
    return { url: addons + specifier.slice('three/addons/'.length), shortCircuit: true };
  return next(specifier, context);
}
