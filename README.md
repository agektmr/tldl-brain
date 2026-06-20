# 🎧 TLDL - Too Long; Didn't Listen

Transform saved articles into a personalized daily podcast. Save articles with a browser extension, and get a professionally narrated audio digest delivered to your podcast app every morning.

## Features

- **Browser Extension** - One-click save from any webpage
- **Smart Summarization** - AI extracts key insights from articles
- **Daily Podcast** - Professionally scripted and narrated with Gemini TTS
- **Multi-page Support** - Handles paginated articles automatically
- **Transcript View** - Read along while listening
- **Episode History** - Browse all past episodes with pagination
- **Inline Title Editing** - Edit article titles directly from the articles page
- **Article Re-adding** - Re-add previously saved articles on a different day for the next podcast

## Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│  Chrome         │────▶│  Cloud Run      │────▶│  Firestore      │
│  Extension      │     │  API (Hono)     │     │                 │
└─────────────────┘     └─────────────────┘     └─────────────────┘
                               │
                    ┌──────────┴──────────┐
                    ▼                     ▼
          ┌─────────────────┐   ┌─────────────────┐
          │  Summarizer     │   │  Podcaster      │
          │  Job (hourly)   │   │  Job (hourly)   │
          └────────┬────────┘   └────────┬────────┘
                   │                     │
                   ▼                     ▼
          ┌─────────────────┐   ┌─────────────────┐
          │  Gemini Flash   │   │  Gemini Pro +   │
          │  Summarize      │   │  TTS            │
          └─────────────────┘   └────────┬────────┘
                                         ▼
                                ┌─────────────────┐
                                │  GCS → RSS      │
                                │  Podcast Feed   │
                                └─────────────────┘
```

## Tech Stack

| Component | Technology |
|-----------|------------|
| API | Hono + TypeScript |
| Extension | Chrome Manifest V3 |
| Database | Firestore |
| Storage | Google Cloud Storage |
| Scraping | Puppeteer + Readability |
| Summarization | Gemini 3.0 Flash |
| Scripting | Gemini 3.0 Flash |
| TTS | Google Cloud Text-to-Speech |
| Deployment | Cloud Run |

## Project Structure

```
tldl/
├── packages/
│   ├── api/           # Hono REST API
│   ├── jobs/          # Batch jobs (summarizer, podcaster)
│   ├── extension/     # Chrome extension
│   └── shared/        # Types & constants
├── scripts/           # Deployment scripts
├── PDD.md             # Product Design Document
└── PRD.md             # Product Requirements Document
```

## Quick Start

### Prerequisites

- Node.js 20+
- pnpm 9+
- Google Cloud project with Firestore enabled
- Gemini API key

### Installation

```bash
# Clone and install
git clone https://github.com/user/tldl.git
cd tldl
pnpm install

# Build shared types
pnpm --filter @tldl/shared build
```

### Local Development

```bash
# Start API server
pnpm dev

# Run tests
pnpm test

# Type check
pnpm typecheck
```

### Firestore Emulator

For local development with a real Firestore instance (instead of mocks):

**Prerequisites:** Install Firebase CLI globally: `npm install -g firebase-tools`

```bash
# Terminal 1: Start the emulator
pnpm emulator

# Terminal 2: Start API server connected to emulator
pnpm dev:emulator
```

The Emulator UI is available at `http://localhost:4000` to view/edit data.

### Environment Variables

Copy `.env.example` to `.env` and configure:

```bash
cp .env.example .env
```

| Variable | Required | Description |
|----------|----------|-------------|
| `GOOGLE_CLOUD_PROJECT` | Yes | Your GCP project ID |
| `GOOGLE_CLOUD_QUOTA_PROJECT` | Yes | Project for API billing (usually same as above) |
| `GEMINI_API_KEY` | Yes | API key from [Google AI Studio](https://aistudio.google.com/apikey) |
| `GOOGLE_APPLICATION_CREDENTIALS` | No | Path to service account JSON key (optional for local dev) |

### GCP Setup

1. **Create a GCP project** at [console.cloud.google.com](https://console.cloud.google.com)

2. **Enable required APIs:**
   ```bash
   gcloud services enable firestore.googleapis.com --project=YOUR_PROJECT
   gcloud services enable storage.googleapis.com --project=YOUR_PROJECT
   gcloud services enable texttospeech.googleapis.com --project=YOUR_PROJECT
   ```

3. **Set up authentication (choose one):**

   **Option A: ADC (recommended for local development)**
   ```bash
   gcloud auth application-default login
   gcloud auth application-default set-quota-project YOUR_PROJECT
   ```

   **Option B: Service Account (recommended for CI/production)**
   - Create service account in GCP Console
   - Grant roles: `Cloud Datastore User`, `Storage Object Admin`, `Service Usage Consumer`
   - Download JSON key and set `GOOGLE_APPLICATION_CREDENTIALS` in `.env`

4. **Create Firestore database:**
   ```bash
   gcloud firestore databases create --location=us-central1 --project=YOUR_PROJECT
   ```

5. **Create Firestore indexes** (required for queries):
   ```bash
   # User Articles index (for dashboard and podcaster)
   gcloud firestore indexes composite create \
     --collection-group=user_articles \
     --field-config=field-path=userId,order=ASCENDING \
     --field-config=field-path=status,order=ASCENDING \
     --field-config=field-path=addedAt,order=DESCENDING \
     --project=YOUR_PROJECT

   # Daily digests index (for dashboard)
   gcloud firestore indexes composite create \
     --collection-group=daily_digests \
     --field-config=field-path=userId,order=ASCENDING \
     --field-config=field-path=createdAt,order=DESCENDING \
     --project=YOUR_PROJECT
   ```

6. **Create GCS bucket for podcasts:**
   ```bash
   gsutil mb gs://YOUR_PROJECT-podcasts
   ```

### Running Batch Jobs Locally

```bash
# With Firestore emulator (recommended)
pnpm emulator           # Terminal 1: Start emulator
pnpm summarizer:local   # Terminal 2: Run summarizer
pnpm podcaster:local    # Terminal 2: Run podcaster

# Against production Firestore
pnpm --filter @tldl/jobs summarizer
pnpm --filter @tldl/jobs podcaster --force
```

## Chrome Extension

### Build

```bash
pnpm --filter @tldl/extension build
```

### Install in Chrome

1. Open `chrome://extensions`
2. Enable "Developer mode"
3. Click "Load unpacked"
4. Select `packages/extension/dist`

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/signup` | Create new user |
| POST | `/api/auth/login` | Login and get session |
| POST | `/api/auth/logout` | Logout and clear session |
| GET | `/api/users/config` | Get podcast settings |
| PUT | `/api/users/config` | Update settings |
| GET | `/api/articles` | List saved articles |
| GET | `/feed/:rssToken.xml` | RSS podcast feed |
| GET | `/dashboard` | Web dashboard (session-based) |
| GET | `/transcript/:date` | Episode transcript |
| GET | `/articles` | Paginated article list (inline editing) |
| GET | `/episodes` | Paginated episode list |

## Deployment

### Deploy to Cloud Run

```bash
# Set environment
export GOOGLE_CLOUD_PROJECT="tldl-app"
export GEMINI_API_KEY="your-gemini-api-key"

# Authenticate Docker
gcloud auth configure-docker

# Deploy everything
./scripts/deploy.sh

# Set up hourly job triggers
./scripts/setup-scheduler.sh
```

### Using Cloud Build

```bash
gcloud builds submit --config cloudbuild.yaml
```

## Batch Jobs

### Summarizer (Hourly)

1. Fetches pending articles (limit: 50)
2. Scrapes content with Puppeteer (multi-page support)
3. Generates summary with Gemini 3 Flash
4. Updates article status to `summarized`

```bash
pnpm --filter @tldl/jobs summarizer
```

### Podcaster (Hourly)

1. Finds users whose podcast time matches
2. Generates 3-stage podcast script (synthesis → transitions → final)
3. Creates audio with Gemini 2.5 Flash TTS
4. Uploads to GCS, creates RSS entry

```bash
pnpm --filter @tldl/jobs podcaster
```

## Testing

```bash
# Run all tests
pnpm test

# Watch mode
pnpm --filter @tldl/api test:watch
```

Test coverage:
- **Shared:** 11 tests (constants validation)
- **API:** 10 tests (users + articles routes)

## Data Schema

### Users (`/users/{userId}`)

```typescript
{
  id: string;
  email?: string;          // Future: account recovery
  passkeyUserId?: string;  // Future: WebAuthn
  rssToken: string;
  podcastConfig: {
    time: "07:00",
    timezone: "UTC",
    voice: "Kore"
  };
}
```

### Articles (`/articles/{articleId}`)

```typescript
{
  id: string;
  url: string;
  canonicalUrl: string;
  urlHash: string;
  title: string;
  hostname: string;
  status: "pending" | "summarized" | "failed";
  summary?: string;
  fullText?: string;
  addedAt: Date;
}
```

### User Articles (`/user_articles/{userArticleId}`)

```typescript
{
  id: string;
  userId: string;
  articleId: string;
  status: "pending" | "podcasted";
  addedAt: Date;
}
```

## License

MIT
