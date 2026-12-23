import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const distDir = 'dist';
const items = ['index.html', 'main.js', 'styles.css', 'assets'];

if (existsSync(distDir)) {
  rmSync(distDir, { recursive: true, force: true });
}
mkdirSync(distDir, { recursive: true });

for (const item of items) {
  if (existsSync(item)) {
    cpSync(item, join(distDir, item), { recursive: true });
  }
}

console.log(`Build concluído: arquivos copiados para ./${distDir}`);
