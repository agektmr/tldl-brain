import './dist/lib/env.js';
import { collections } from './dist/lib/firestore.js';
import { decrypt } from '../../packages/shared/dist/crypto.js';
import { GoogleGenAI } from '@google/genai';

async function test() {
  const uid = '7e8d7b3c-f681-402e-80f7-d50e357e28de';
  console.log('Fetching user...');
  const doc = await collections.users.doc(uid).get();
  if (!doc.exists) {
    console.log('User not found');
    return;
  }
  
  const blob = doc.data().geminiApiKey;
  console.log('Has geminiApiKey:', !!blob);
  
  if (!blob) {
    console.log('No key stored');
    return;
  }
  
  const key = decrypt(blob);
  console.log('Decrypted key length:', key.length);
  console.log('Prefix:', key.substring(0, 7) + '...');
  
  console.log('Testing Gemini API...');
  const ai = new GoogleGenAI({ apiKey: key });
  const response = await ai.models.generateContent({
    model: 'gemini-flash-latest',
    contents: 'Say hello in one word.',
  });
  console.log('SUCCESS:', response.text);
}

test().catch(e => {
  console.error('ERROR:', e.message);
  if (e.stack) console.error(e.stack);
  process.exit(1);
});
