import { resolve } from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

// Load .env from monorepo root
const __dirname = fileURLToPath(new URL('.', import.meta.url));
const envPath = resolve(__dirname, '../../../.env');

dotenv.config({ path: envPath, override: true });

// Log loaded env vars for debugging (only in development)
if (process.env.NODE_ENV !== 'production') {
  console.log(`📁 Loaded .env from: ${envPath}`);
  if (process.env.INVITATION_CODE) {
    console.log(`🔑 INVITATION_CODE is set`);
  }
}
