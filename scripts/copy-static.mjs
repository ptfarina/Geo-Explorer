import { cpSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');

mkdirSync(dist, { recursive: true });
cpSync(resolve(root, 'public/manifest.json'), resolve(dist, 'manifest.json'));
cpSync(resolve(root, 'public/icons'), resolve(dist, 'icons'), { recursive: true });
console.log('static assets copied to dist/');
