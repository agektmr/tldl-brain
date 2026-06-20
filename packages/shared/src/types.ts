// Shared configuration from config.json
export interface SharedConfig {
  EXTENSION_ID: string;
  ALLOWED_ORIGINS: string[];
  ALLOWED_ORIGIN_PATTERNS: string[];
  MANIFEST_URL_PATTERNS: string[];
}

// User document in Firestore /users/{userId}
export interface User {
  id: string;
  email: string;
  passkeyUserId?: string; // Future - WebAuthn user handle
  rssToken: string;
  podcastConfig: PodcastConfig;
  /** Encrypted per packages/shared/src/crypto.ts. Absent until configured. */
  geminiApiKey?: EncryptedBlob;
  /** Set when PUT /api/users/config validated the key against Gemini. */
  geminiKeyValidatedAt?: Date;
  /** @deprecated Use webhookProviders[provider].webhookSecret */
  webhookSecret?: string;
  /** @deprecated Use webhookProviders.resend.config.apiKey */
  resendApiKey?: string;
  /** Per-provider webhook configuration, keyed by provider slug (e.g. "resend") */
  webhookProviders?: Record<string, UserWebhookProvider>;
  createdAt: Date;
  updatedAt: Date;
}

export interface PodcastConfig {
  time: string; // HH:MM format, e.g., "07:00"
  timezone: string; // IANA timezone, e.g., "UTC", "America/Los_Angeles"
  voice: VoiceOption;
  language: LanguageOption;
}

export interface UserWebhookProvider {
  webhookSecret?: string; // Svix signing secret
  config?: Record<string, string>; // Provider-specific credentials (e.g. Resend apiKey)
}

export type VoiceOption = 'Kore' | 'Charon' | 'Aoede' | 'Fenrir' | 'Puck';

export type LanguageOption = 'en' | 'ja';

// Credential document in Firestore /credentials/{credentialId} (Future)
export interface Credential {
  id: string;                    // Credential ID (Base64URL) — also the Firestore document ID
  userId: string;                // Reference to /users/{userId}
  passkeyUserId: string;         // WebAuthn user handle (Base64URL)
  credentialPublicKey: string;   // COSE public key (Base64URL)
  credentialType: string;        // 'public-key'
  credentialDeviceType: 'singleDevice' | 'multiDevice';
  credentialBackedUp: boolean;
  aaguid: string;                // Authenticator AAGUID for provider identification
  counter: number;               // Signature counter for replay prevention
  transports: string[];          // e.g. ['internal', 'hybrid']
  name: string;                  // Provider name derived from AAGUID registry
  providerIcon?: string;         // Data URL icon derived from AAGUID registry
  lastUsedAt?: number;           // Unix timestamp (ms)
  registeredAt: number;          // Unix timestamp (ms)
}

// Session document in Firestore /sessions/{sessionToken}
export interface Session {
  sessionToken: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
}

// Article document in Firestore /articles/{articleId}
// Shared across users - ownership tracked via UserArticle junction
export interface Article {
  id: string;
  url: string; // Original submitted URL
  canonicalUrl: string; // From <link rel="canonical"> or og:url or normalized
  urlHash: string; // SHA-256 hash of canonicalUrl for efficient lookup
  title: string;
  hostname: string; // Extracted from URL
  fullText?: string;
  /** @deprecated Use summaryUrl/summaryGcsPath instead. Kept for backward compat with old articles. */
  summary?: string;
  summaryUrl?: string; // Public GCS URL for summary markdown file
  summaryGcsPath?: string; // GCS object path for SDK access
  status: ArticleStatus; // Global processing status
  addedAt: Date; // First time any user added this article
  errorLog?: string;
  tags?: string[];
}

// Global article processing status (content-level)
export type ArticleStatus = 'pending' | 'summarized' | 'failed';

// UserArticle junction document in Firestore /user_articles/{userArticleId}
// Links users to articles with per-user status
export interface UserArticle {
  id: string;
  userId: string;
  articleId: string;
  status: UserArticleStatus; // Per-user consumption status
  addedAt: Date; // When THIS user added the article
  isFavorite?: boolean;
  tags?: string[]; // Copied from article at creation or after summarization
}

// Per-user consumption status
export type UserArticleStatus = 'pending' | 'podcasted';

// Daily digest document in Firestore /daily_digests/{digestId}
export interface DailyDigest {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  title?: string; // AI-generated episode title
  audioGcsPath: string;
  audioUrl: string; // Public URL or signed URL
  script: string;
  showNotes: string; // Title, link, and summary per article
  articleIds: string[];
  duration?: number; // Duration in seconds
  lrc?: string; // JSON array of paragraph start times in seconds
  createdAt: Date;
  isFavorite?: boolean;
  tags?: string[];
  index?: number; // 1-based index for multiple episodes on the same day
}

// API request/response types
export interface CreateUserRequest {
  userId?: string;
  email?: string;
  rssToken?: string;
}

export interface CreateUserResponse {
  userId: string;
  rssToken: string;
}

export interface SaveArticleRequest {
  url: string;
  title: string;
  content?: string; // Optional pre-fetched content from extension (for x.com)
}

export interface SaveArticleResponse {
  id: string;
  url: string;
  title: string;
  hostname: string;
  status: ArticleStatus;
  userStatus: UserArticleStatus;
  addedAt: string;
  isNew: boolean; // True if article was newly created, false if already existed
}

export interface UpdateConfigRequest {
  time?: string;
  timezone?: string;
  voice?: VoiceOption;
  language?: LanguageOption;
  /** Plaintext API key; server validates + encrypts + stores. */
  geminiApiKey?: string;
}

export interface ArticleListResponse {
  articles: Array<{
    id: string;
    url: string;
    title: string;
    hostname: string;
    status: ArticleStatus;
    userStatus: UserArticleStatus;
    summary?: string;
    summaryUrl?: string;
    addedAt: string; // When the current user added the article
    isFavorite?: boolean;
    tags?: string[];
  }>;
}

export interface DigestListResponse {
  digests: Array<{
    id: string;
    date: string;
    audioUrl: string;
    transcriptUrl: string;
    articleCount: number;
    createdAt: string;
  }>;
}

export interface PaginatedArticleListResponse {
  articles: ArticleListResponse['articles'];
  total: number;
  page: number;
  totalPages: number;
}

// RSS Feed document in Firestore /rss_feeds/{feedId}
// Shared across users — stored once, deduped by URL
export interface RssFeed {
  id: string;
  url: string;
  title?: string; // Auto-populated from feed metadata
  lastFetchedAt?: Date;
  lastError?: string;
  addedAt: Date;
}

// Per-user RSS feed subscription in Firestore /user_rss_feeds/{id}
export interface UserRssFeed {
  id: string;
  userId: string;
  feedId: string; // Reference to RssFeed
  addedAt: Date;
}

// RSS Feed entry in Firestore /rss_feed_entries/{entryId}
export interface RssFeedEntry {
  id: string;
  feedId: string; // Reference to RssFeed
  title: string;
  url: string;
  urlHash: string; // SHA-256 hash for deduplication
  publishedAt: Date;
  author?: string;
  summary?: string; // Description/summary from the feed
  feedTitle?: string; // Copied from parent feed for display
}

// Webhook event document in Firestore /webhook_events/{svixId}
export interface WebhookEvent {
  id: string;         // svix-id header value
  provider: string;   // e.g., "resend"
  eventType: string;  // e.g., "email.received"
  processedAt: Date;
}

// Encrypted value produced by packages/shared/src/crypto.ts
export interface EncryptedBlob {
  v: number;   // Encryption key version (starts at 1)
  iv: string;  // Base64-encoded 12-byte IV
  tag: string; // Base64-encoded 16-byte GCM auth tag
  ct: string;  // Base64-encoded ciphertext
}

export type NotificationType =
  | 'gemini_key_missing'
  | 'gemini_key_invalid'
  | 'summarization_failed'
  | 'podcast_failed'
  | 'tts_failed'
  | 'quota_exceeded'
  | 'generic_error';

export type NotificationSeverity = 'info' | 'warning' | 'error';

// Firestore document: /user_notifications/{id}
export interface UserNotification {
  id: string;
  userId: string;
  type: NotificationType;
  severity: NotificationSeverity;
  message: string;
  context?: Record<string, string>;
  createdAt: Date;
  readAt?: Date | null;
}

export type JobType = 'summarizer' | 'podcaster' | 'wikifetch' | 'wikibuild' | 'podcastgen';
export type JobRunStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'skipped';

// Firestore document: /job_runs/{id}
export interface JobRun {
  id: string;
  userId: string;
  type: JobType;
  status: JobRunStatus;
  triggeredBy: 'manual' | 'cron';
  queuedAt: Date;
  startedAt?: Date;
  finishedAt?: Date;
  cloudRunExecution?: string;
  error?: string;
  /** Items processed in this run (Brain jobs). */
  itemsProcessed?: number;
}

// ===== TLDL Brain (see devdocs/PDD.md §3) =====

// Source intake status flow: queued → fetched → processed (or failed)
export type SourceStatus = 'queued' | 'fetched' | 'processed' | 'failed';

// Firestore document: /sources/{sourceId}
// Article intake queue & dedup. Created exclusively by POST /add.
// Scoped per user: each user has their own knowledge base.
export interface Source {
  id: string;
  userId: string; // Owner — sources are per-user
  url: string; // Original submitted URL
  canonicalUrl: string;
  urlHash: string; // SHA-256 of canonicalUrl (dedup key)
  title: string;
  hostname: string;
  status: SourceStatus;
  filePath?: string; // Wiki-relative path under raw/articles/ (set when fetched)
  sha256?: string; // Hash of raw content body (set when fetched)
  errorLog?: string;
  queuedAt: Date;
  fetchedAt?: Date;
  processedAt?: Date;
}

export type WikiPageType = 'entity' | 'concept' | 'comparison' | 'query';
export type WikiConfidence = 'high' | 'medium' | 'low';

// Firestore document: /wiki_pages/{userId}--{type}--{slug}
// Index of wiki pages for fast querying; page content lives on the wiki filesystem.
// Scoped per user: each user has their own knowledge base.
export interface WikiPage {
  id: string; // Composite: `${userId}--${type}--${slug}` (slugs unique per user+type)
  userId: string; // Owner — wiki pages are per-user
  slug: string;
  title: string;
  type: WikiPageType;
  aliases: string[]; // Normalized alternate names for entity resolution
  tags: string[];
  sources: string[]; // Source doc IDs this page derives from
  wikilinks: string[]; // Outbound [[links]] (target slugs)
  createdAt: Date;
  updatedAt: Date;
  confidence: WikiConfidence;
  contested: boolean;
}

export type PodcastEpisodeStatus = 'generated' | 'published';

// Firestore document: /podcast_scripts/{episodeId}
export interface PodcastScript {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  title: string;
  scriptFilePath: string; // Wiki-relative, e.g. podcast/scripts/2026-06-11.md
  audioFilePath: string; // Wiki-relative, e.g. podcast/audio/2026-06-11.mp3
  sourceWikiPages: string[]; // WikiPage doc IDs used for this episode
  duration?: number; // Seconds
  lrc?: string; // JSON array of paragraph start times (same as DailyDigest)
  status: PodcastEpisodeStatus;
  createdAt: Date;
}
