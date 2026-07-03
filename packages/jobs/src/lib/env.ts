import { resolve } from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

// Load .env from monorepo root
const __dirname = fileURLToPath(new URL('.', import.meta.url));
const envPath = resolve(__dirname, '../../../../.env');

dotenv.config({ path: envPath, override: process.env.NODE_ENV !== 'production' });

// Only use emulator in development if no production Firestore config is present
if (process.env.NODE_ENV !== 'production' && !process.env.FIRESTORE_EMULATOR_HOST && !process.env.GOOGLE_APPLICATION_CREDENTIALS && !process.env.GOOGLE_CLOUD_PROJECT) {
  // Default to emulator in dev mode for convenience when no real credentials present
  process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8081';
}

if (process.env.NODE_ENV !== 'production') {
  console.log(`📁 Loaded .env from: ${envPath}`);
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    console.log(`🤖 Using Firestore Emulator: ${process.env.FIRESTORE_EMULATOR_HOST}`);
  }
}
