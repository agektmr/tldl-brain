import { defineConfig, loadEnv, Plugin } from 'vite';
import { resolve } from 'path';
import fs from 'fs';
import path from 'path';
import config from '../shared/src/config.json';

// Monorepo root directory (two levels up from packages/extension)
const rootDir = resolve(__dirname, '../..');

// Custom plugin to generate manifest.json from template
function generateManifest(): Plugin {
  return {
    name: 'generate-manifest',
    buildStart() {
      const templatePath = resolve(__dirname, 'public/manifest.template.json');
      const outputPath = resolve(__dirname, 'public/manifest.json');

      const template = fs.readFileSync(templatePath, 'utf-8');

      // Replace placeholders with config values
      // For host_permissions array: replace the placeholder string with spread values
      const patternsJson = JSON.stringify(config.MANIFEST_URL_PATTERNS);
      const patternsWithoutBrackets = patternsJson.slice(1, -1); // Remove [ and ]

      const manifest = template
        .replace('"__MANIFEST_URL_PATTERNS__"', patternsWithoutBrackets) // For use in arrays
        .replace('"__MANIFEST_URL_PATTERNS__"', patternsJson); // For externally_connectable.matches

      fs.writeFileSync(outputPath, manifest);
      console.log('Generated manifest.json from template');
    },
  };
}

export default defineConfig(({ mode }) => {
  // Load env file from monorepo root
  const env = loadEnv(mode, rootDir, '');

  // Priority: process.env > .env file > manual parse fallback > default
  let appBaseUrl = process.env.APP_BASE_URL || env.APP_BASE_URL;

  // Manual fallback if loadEnv fails to pick up non-VITE_ prefixed vars
  if (!appBaseUrl) {
    const envPath = path.join(rootDir, '.env');
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf-8');
      const match = content.match(/^APP_BASE_URL=(.*)$/m);
      if (match) {
        appBaseUrl = match[1].trim();
      }
    }
  }

  appBaseUrl = appBaseUrl || 'http://localhost:8080';

  return {
    define: {
      'import.meta.env.APP_BASE_URL': JSON.stringify(appBaseUrl),
    },
    plugins: [generateManifest()],
    build: {
      outDir: 'dist',
      emptyDirBeforeWrite: true,
      rollupOptions: {
        input: {
          popup: resolve(__dirname, 'src/popup.ts'),
          background: resolve(__dirname, 'src/background.ts'),
        },
        output: {
          entryFileNames: '[name].js',
          chunkFileNames: '[name].js',
          assetFileNames: '[name].[ext]',
        },
      },
    },
    publicDir: 'public',
  };
});
