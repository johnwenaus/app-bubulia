import { cpSync, mkdirSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vite';

const projectDirectory = process.cwd();
const nativePackageName = `lancedb-${process.platform}-${process.arch}`;
const copyLanceDbNativePackage: Plugin = {
  name: 'copy-lancedb-native-package',
  closeBundle() {
    const sourcePath = join(
      projectDirectory,
      'node_modules',
      '@lancedb',
      nativePackageName,
    );
    const destinationPath = join(
      projectDirectory,
      '.vite',
      'build',
      'node_modules',
      '@lancedb',
      nativePackageName,
    );
    mkdirSync(dirname(destinationPath), { recursive: true });
    cpSync(realpathSync(sourcePath), destinationPath, { recursive: true });
  },
};

export default defineConfig({
  plugins: [copyLanceDbNativePackage],
  build: {
    rollupOptions: {
      // Transformers needs its Node entrypoint's import.meta.url at runtime.
      external: ['@huggingface/transformers', /^@lancedb\/lancedb-/],
    },
  },
});
