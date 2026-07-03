#!/usr/bin/env node
// TLDL Brain CLI — invoke local Brain API without browser
// Usage: brain login <email> <rssToken>
//        brain add <url> [--queue]
//        brain status
//        brain run [summarizer|podcaster]
//        brain sources [--status <status>]
//
// Env: TLDL_API_URL (default: http://localhost:8080)
//      TLDL_API_TOKEN (overrides stored session token)

import process from 'node:process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const CONFIG_PATH = path.join(os.homedir(), '.tldl', 'config.json');

function loadConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  } catch {
    return {};
  }
}

function saveConfig(data) {
  fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(data, null, 2) + '\n');
}

const BASE_URL = (process.env.TLDL_API_URL || loadConfig().apiUrl || 'http://localhost:8080').replace(/\/$/, '');
const TOKEN = process.env.TLDL_API_TOKEN || loadConfig().sessionToken;

function usage() {
  console.log(`
Usage: brain <command> [options]

Commands:
  login <email> <rssToken>
                      Authenticate and store session token in ~/.tldl/config.json

  add <url>           Add an article (default: sync=true, waits for completion)
    --queue           Queue for background processing instead of sync
    --title <title>   Optional title hint for the article

  status              Show current job queue and recent source status counts

  run [type]          Trigger a background job manually
    type: summarizer | podcaster  (default: summarizer)

  sources [--status <status>]
                      List recent source articles (max 50)

Environment variables:
  TLDL_API_URL        Brain base URL (default: http://localhost:8080)
  TLDL_API_TOKEN      Bearer token override (skips ~/.tldl/config.json)

Examples:
  brain login agektmr@gmail.com <your-rssToken>
  brain add "https://example.com/article"
  brain add "https://example.com/article" --queue
  brain status
  brain run summarizer
  brain sources --status failed
`);
}

async function api(path, opts = {}) {
  if (!TOKEN) {
    console.error('Error: TLDL_API_TOKEN is not set.');
    process.exit(1);
  }
  const url = `${BASE_URL}${path}`;
  const res = await fetch(url, {
    ...opts,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(opts.headers || {}),
    },
  });

  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    let detail = text;
    try {
      const json = JSON.parse(text);
      detail = json.error || json.message || JSON.stringify(json);
    } catch {}
    throw new Error(`HTTP ${res.status}: ${detail}`);
  }

  // Some endpoints return empty body on 202
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

async function cmdLogin(argv) {
  const [email, rssToken] = argv;
  if (!email || !rssToken) {
    console.error('Error: email and rssToken are required.');
    console.error('Usage: brain login <email> <rssToken>');
    process.exit(1);
  }

  const url = `${BASE_URL}/api/auth/login`;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email, rssToken }),
    });
  } catch (e) {
    console.error(`❌ Could not reach ${BASE_URL}: ${e.message}`);
    process.exit(1);
  }

  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    let detail = text;
    try { detail = JSON.parse(text).error || text; } catch {}
    console.error(`❌ Login failed (${res.status}): ${detail}`);
    process.exit(1);
  }

  const { sessionToken } = await res.json();
  const config = loadConfig();
  config.sessionToken = sessionToken;
  config.email = email;
  if (process.env.TLDL_API_URL) config.apiUrl = process.env.TLDL_API_URL;
  saveConfig(config);

  console.log(`✅ Logged in as ${email}`);
  console.log(`   Session token stored in ${CONFIG_PATH}`);
}

async function cmdAdd(argv) {
  const urlArg = argv[0];
  if (!urlArg) {
    console.error('Error: URL is required for "add" command.');
    usage();
    process.exit(1);
  }

  const queueIndex = argv.indexOf('--queue');
  const titleIndex = argv.indexOf('--title');
  const isQueue = queueIndex !== -1;
  const title = titleIndex !== -1 && argv[titleIndex + 1] ? argv[titleIndex + 1] : undefined;

  const endpoint = isQueue ? '/add' : '/add?sync=true';
  const body = title ? { url: urlArg, title } : { url: urlArg };

  console.log(`${isQueue ? '🔜 Queuing' : '🔄 Submitting'} ${urlArg} ...`);

  try {
    const data = await api(endpoint, {
      method: 'POST',
      body: JSON.stringify(body),
    });

    if (isQueue) {
      console.log(`✅ Queued successfully (${data.message || 'ok'})`);
      return;
    }

    // sync path result
    if (data.success) {
      console.log(`✅ Sync complete!`);
      if (data.rawPath) console.log(`   raw:    ${data.rawPath}`);
      if (data.concepts && data.concepts.length) console.log(`   concepts: ${data.concepts.join(', ')}`);
      if (data.entities && data.entities.length) console.log(`   entities: ${data.entities.join(', ')}`);
      if (data.socialDraft?.ja) console.log(`   social:   ${data.socialDraft.ja.substring(0, 60)}...`);
    } else if (data.message === 'Article already saved') {
      console.log(`ℹ️ ${data.message}`);
    } else {
      console.log(`   Status: ${data.message || 'done'}`);
    }
  } catch (e) {
    console.error(`❌ Failed: ${e.message}`);
    process.exit(1);
  }
}

async function cmdStatus() {
  try {
    const [jobs, sources] = await Promise.all([
      api('/api/jobs/status'),
      api('/api/sources?limit=1').catch(() => ({ sources: [] })),
    ]);

    console.log('\n🧠 TLDL Brain Status');
    console.log(`   API:      ${BASE_URL}`);

    if (jobs.active) {
      console.log(`   Active:   ${jobs.active.type} (${jobs.active.status})`);
    } else {
      console.log(`   Active:   none`);
    }
    console.log(`   Queued:   ${Array.isArray(jobs.queued) ? jobs.queued.length : 0}`);

    // Summarize source statuses quickly by fetching all and counting
    const allSources = await api('/api/sources?limit=200').catch(() => ({ sources: [] }));
    const counts = allSources.sources.reduce((acc, s) => {
      acc[s.status] = (acc[s.status] || 0) + 1;
      return acc;
    }, {});
    if (Object.keys(counts).length) {
      console.log(`   Sources:  ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(', ')}`);
    }
    console.log();
  } catch (e) {
    console.error(`❌ Failed to fetch status: ${e.message}`);
    process.exit(1);
  }
}

async function cmdRun(argv) {
  const type = argv[0] || 'summarizer';
  if (!['summarizer', 'podcaster'].includes(type)) {
    console.error('Error: type must be "summarizer" or "podcaster".');
    process.exit(1);
  }

  try {
    const data = await api('/api/jobs/run', {
      method: 'POST',
      body: JSON.stringify({ type }),
    });
    console.log(`✅ Job triggered: ${type}`);
    console.log(`   runId:       ${data.run?.id || 'n/a'}`);
    console.log(`   status:      ${data.run?.status || 'n/a'}`);
    if (data.run?.cloudRunExecution) console.log(`   execution:   ${data.run.cloudRunExecution}`);
    console.log();
  } catch (e) {
    console.error(`❌ Failed to trigger job: ${e.message}`);
    process.exit(1);
  }
}

async function cmdSources(argv) {
  const statusIdx = argv.indexOf('--status');
  const status = statusIdx !== -1 && argv[statusIdx + 1] ? argv[statusIdx + 1] : undefined;

  const qs = status ? `?status=${encodeURIComponent(status)}&limit=50` : '?limit=50';
  try {
    const data = await api(`/api/sources${qs}`);
    const list = data.sources || [];
    if (!list.length) {
      console.log('No sources found.\n');
      return;
    }

    console.log(`\n📄 Sources (${list.length} shown)`);
    for (const s of list) {
      const title = (s.title || 'Untitled').substring(0, 55);
      const err = s.errorLog ? ' ⚠️' : '';
      console.log(`   [${(s.status || '?').padStart(12)}] ${title}${err}`);
      console.log(`              ${s.url}`);
    }
    console.log();
  } catch (e) {
    console.error(`❌ Failed to list sources: ${e.message}`);
    process.exit(1);
  }
}

// Main dispatcher
const args = process.argv.slice(2);
const cmd = args[0];
const rest = args.slice(1);

if (!cmd || cmd === '-h' || cmd === '--help') {
  usage();
  process.exit(0);
}

switch (cmd) {
  case 'login':
    await cmdLogin(rest);
    break;
  case 'add':
    await cmdAdd(rest);
    break;
  case 'status':
    await cmdStatus();
    break;
  case 'run':
    await cmdRun(rest);
    break;
  case 'sources':
    await cmdSources(rest);
    break;
  default:
    console.error(`Unknown command: ${cmd}`);
    usage();
    process.exit(1);
}
