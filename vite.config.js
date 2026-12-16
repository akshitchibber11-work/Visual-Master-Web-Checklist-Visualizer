import { defineConfig } from 'vite';
import { copyFileSync, mkdirSync, existsSync } from 'fs';

export default defineConfig({
  plugins: [
    {
      name: 'copy-asset-folder',
      closeBundle() {
        if (existsSync('Asset/QR.jpeg')) {
          mkdirSync('dist/Asset', { recursive: true });
          copyFileSync('Asset/QR.jpeg', 'dist/Asset/QR.jpeg');
        } else if (existsSync('Asset/QR.jpg')) {
          mkdirSync('dist/Asset', { recursive: true });
          copyFileSync('Asset/QR.jpg', 'dist/Asset/QR.jpg');
        }
      }
    }
  ]
});