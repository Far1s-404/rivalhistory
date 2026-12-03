import {
  pgTable, pgEnum, text, uuid, boolean, integer, bigint, real,
  timestamp, jsonb, uniqueIndex, index, primaryKey,
} from "drizzle-orm/pg-core";

// ---------- Enums ----------
export const memberRoleEnum = pgEnum("member_role", ["owner", "admin", "member", "viewer"]);
export const competitorImportanceEnum = pgEnum("competitor_importance", ["low", "medium", "high", "critical"]);
export const pageCategoryEnum = pgEnum("page_category", [
  "homepage", "pricing", "features", "products", "solutions", "changelog", "blog",
  "careers", "documentation", "integrations", "terms", "privacy", "landing", "other",
]);
export const monitorFrequencyEnum = pgEnum("monitor_frequency", [
  "hourly", "every_6_hours", "every_12_hours", "daily", "weekly",
]);
export const pageStatusEnum = pgEnum("page_status", ["active", "paused", "error", "pending"]);
export const jobStatusEnum = pgEnum("job_status", ["queued", "running", "succeeded", "failed", "retrying", "dead"]);
export const jobTypeEnum = pgEnum("job_type", ["crawl_page", "discover_pages", "analyze_change", "send_digest", "generate_report"]);
export const captureMethodEnum = pgEnum("capture_method", ["http", "browser"]);
export const changeTypeEnum = pgEnum("change_type", ["added", "removed", "modified"]);
export const changeCategoryEnum = pgEnum("change_category", [
  "headline", "pricing", "feature", "cta", "marketing_message", "navigation",
  "layout", "branding", "image", "content", "structure", "metadata", "other",
]);
export const notificationChannelEnum = pgEnum("notification_channel", ["in_app", "email", "slack", "webhook"]);
export const subscriptionStatusEnum = pgEnum("subscription_status", [
  "trialing", "active", "past_due", "canceled", "incomplete",
]);
export const billingProviderEnum = pgEnum("billing_provider", ["none", "stripe", "paddle", "lemonsqueezy"]);
export const insightTypeEnum = pgEnum("insight_type", ["change_analysis", "report_summary", "assistant_answer"]);
export const reportKindEnum = pgEnum("report_kind", ["weekly", "monthly", "on_demand"]);
export const assetKindEnum = pgEnum("asset_kind", [
  "screenshot_desktop", "screenshot_mobile", "screenshot_full", "raw_html", "diff_image", "other",
]);

// ---------- Auth (better-auth core tables) ----------
export const users = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  isAdmin: boolean("is_admin").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("session_user_idx").on(t.userId)]);

export const accounts = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("account_user_idx").on(t.userId)]);

export const verifications = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("verification_identifier_idx").on(t.identifier)]);

// ---------- Tenancy ----------
export const workspaces = pgTable("workspace", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  companyName: text("company_name"),
  companyUrl: text("company_url"),
  logoUrl: text("logo_url"),
  imageRetentionDays: integer("image_retention_days").default(90), // screenshots older than this are thinned to one per month per page; null = keep everything
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const workspaceMembers = pgTable("workspace_member", {
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: memberRoleEnum("role").notNull().default("member"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.workspaceId, t.userId] })]);

export const workspaceInvitations = pgTable("workspace_invitation", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: memberRoleEnum("role").notNull().default("member"),
  token: text("token").notNull().unique(),
  invitedBy: text("invited_by").notNull().references(() => users.id),
  status: text("status").notNull().default("pending"), // pending | accepted | revoked | expired
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("invitation_ws_email_idx").on(t.workspaceId, t.email)]);

// ---------- Competitors ----------
export const projects = pgTable("project", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  industry: text("industry"),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("project_ws_idx").on(t.workspaceId)]);

export const competitors = pgTable("competitor", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  domain: text("domain").notNull(),
  url: text("url").notNull(),
  description: text("description"),
  logoUrl: text("logo_url"),
  faviconUrl: text("favicon_url"),
  industry: text("industry"),
  importance: competitorImportanceEnum("importance").notNull().default("medium"),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  notes: text("notes"),
  metadata: jsonb("metadata").$type<Record<string, string>>().notNull().default({}),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("competitor_ws_idx").on(t.workspaceId),
  uniqueIndex("competitor_ws_domain_idx").on(t.workspaceId, t.domain),
]);

export const competitorGroups = pgTable("competitor_group", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("compgroup_ws_idx").on(t.workspaceId)]);

export const competitorGroupMembers = pgTable("competitor_group_member", {
  groupId: uuid("group_id").notNull().references(() => competitorGroups.id, { onDelete: "cascade" }),
  competitorId: uuid("competitor_id").notNull().references(() => competitors.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.groupId, t.competitorId] })]);

// ---------- Monitored pages ----------
export const monitoredPages = pgTable("monitored_page", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  competitorId: uuid("competitor_id").notNull().references(() => competitors.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  normalizedUrl: text("normalized_url").notNull(),
  category: pageCategoryEnum("category").notNull().default("other"),
  status: pageStatusEnum("status").notNull().default("pending"),
  frequency: monitorFrequencyEnum("frequency").notNull().default("daily"),
  requiresJs: boolean("requires_js").notNull().default(false),
  lastCrawledAt: timestamp("last_crawled_at", { withTimezone: true }),
  nextCrawlAt: timestamp("next_crawl_at", { withTimezone: true }),
  lastHttpStatus: integer("last_http_status"),
  lastError: text("last_error"),
  note: text("note"), // plain-language remark about this page (not an error), e.g. "not a product page"
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
  discoveredAutomatically: boolean("discovered_automatically").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("page_ws_idx").on(t.workspaceId),
  index("page_competitor_idx").on(t.competitorId),
  index("page_next_crawl_idx").on(t.status, t.nextCrawlAt),
  uniqueIndex("page_comp_url_idx").on(t.competitorId, t.normalizedUrl),
]);

export const pageIgnoreRules = pgTable("page_ignore_rule", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  pageId: uuid("page_id").notNull().references(() => monitoredPages.id, { onDelete: "cascade" }),
  selector: text("selector").notNull(), // CSS selector or XPath ignored during comparison
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("ignore_page_idx").on(t.pageId)]);

// ---------- Crawl jobs ----------
export const crawlJobs = pgTable("crawl_job", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  pageId: uuid("page_id").references(() => monitoredPages.id, { onDelete: "cascade" }),
  type: jobTypeEnum("type").notNull().default("crawl_page"),
  status: jobStatusEnum("status").notNull().default("queued"),
  priority: integer("priority").notNull().default(100), // lower = sooner
  runAt: timestamp("run_at", { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(4),
  lastError: text("last_error"),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  result: jsonb("result").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("crawljob_ws_idx").on(t.workspaceId),
  index("crawljob_sched_idx").on(t.status, t.priority, t.runAt),
]);

export const crawlAttempts = pgTable("crawl_attempt", {
  id: uuid("id").defaultRandom().primaryKey(),
  jobId: uuid("job_id").notNull().references(() => crawlJobs.id, { onDelete: "cascade" }),
  attemptNumber: integer("attempt_number").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  httpStatus: integer("http_status"),
  method: captureMethodEnum("method"),
  durationMs: integer("duration_ms"),
  bytesFetched: bigint("bytes_fetched", { mode: "number" }),
  error: text("error"),
}, (t) => [index("attempt_job_idx").on(t.jobId)]);

// ---------- Snapshots ----------
export const snapshots = pgTable("snapshot", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  pageId: uuid("page_id").notNull().references(() => monitoredPages.id, { onDelete: "cascade" }),
  jobId: uuid("job_id").references(() => crawlJobs.id, { onDelete: "set null" }),
  capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
  httpStatus: integer("http_status"),
  method: captureMethodEnum("method").notNull(),
  finalUrl: text("final_url"),
  title: text("title"),
  metaDescription: text("meta_description"),
  headings: jsonb("headings").$type<{ level: number; text: string }[]>().notNull().default([]),
  links: jsonb("links").$type<{ href: string; text: string }[]>().notNull().default([]),
  visibleText: text("visible_text"),
  normalizedDom: text("normalized_dom"),
  contentHash: text("content_hash"),
  textHash: text("text_hash"),
  wordCount: integer("word_count"),
  fetchDurationMs: integer("fetch_duration_ms"),
  isDuplicate: boolean("is_duplicate").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("snapshot_ws_idx").on(t.workspaceId),
  index("snapshot_page_time_idx").on(t.pageId, t.capturedAt),
  uniqueIndex("snapshot_page_hash_idx").on(t.pageId, t.contentHash),
]);

export const snapshotAssets = pgTable("snapshot_asset", {
  id: uuid("id").defaultRandom().primaryKey(),
  snapshotId: uuid("snapshot_id").notNull().references(() => snapshots.id, { onDelete: "cascade" }),
  kind: assetKindEnum("kind").notNull(),
  storageKey: text("storage_key").notNull(),
  contentType: text("content_type").notNull(),
  byteSize: bigint("byte_size", { mode: "number" }).notNull(),
  width: integer("width"),
  height: integer("height"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("asset_snapshot_idx").on(t.snapshotId)]);

// ---------- Changes ----------
export const detectedChanges = pgTable("detected_change", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  pageId: uuid("page_id").notNull().references(() => monitoredPages.id, { onDelete: "cascade" }),
  previousSnapshotId: uuid("previous_snapshot_id").notNull().references(() => snapshots.id, { onDelete: "cascade" }),
  newSnapshotId: uuid("new_snapshot_id").notNull().references(() => snapshots.id, { onDelete: "cascade" }),
  changeType: changeTypeEnum("change_type").notNull(),
  category: changeCategoryEnum("category").notNull(),
  importanceScore: real("importance_score").notNull().default(0), // 0-100
  confidenceScore: real("confidence_score").notNull().default(0), // 0-1
  summary: text("summary").notNull(),
  previousValue: text("previous_value"),
  newValue: text("new_value"),
  detectedAt: timestamp("detected_at", { withTimezone: true }).notNull().defaultNow(),
  notifiedAt: timestamp("notified_at", { withTimezone: true }),
}, (t) => [
  index("change_ws_idx").on(t.workspaceId, t.detectedAt),
  index("change_page_idx").on(t.pageId, t.detectedAt),
]);

export const changeEvidence = pgTable("change_evidence", {
  id: uuid("id").defaultRandom().primaryKey(),
  changeId: uuid("change_id").notNull().references(() => detectedChanges.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // text_diff | dom_diff | screenshot_region | note
  detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("evidence_change_idx").on(t.changeId)]);

// ---------- Pricing intelligence ----------
export const pricingPlans = pgTable("pricing_plan", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  competitorId: uuid("competitor_id").notNull().references(() => competitors.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  isCurrent: boolean("is_current").notNull().default(true),
  firstSeenSnapshotId: uuid("first_seen_snapshot_id").references(() => snapshots.id, { onDelete: "set null" }),
  lastSeenSnapshotId: uuid("last_seen_snapshot_id").references(() => snapshots.id, { onDelete: "set null" }),
  correctedBy: text("corrected_by").references(() => users.id), // manual correction audit
  imageUrl: text("image_url"), // latest image the page declared
  thumbKey: text("thumb_key"), // stored thumbnail of that image
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("pricingplan_comp_idx").on(t.competitorId)]);

export const pricingHistory = pgTable("pricing_history", {
  id: uuid("id").defaultRandom().primaryKey(),
  planId: uuid("plan_id").notNull().references(() => pricingPlans.id, { onDelete: "cascade" }),
  snapshotId: uuid("snapshot_id").notNull().references(() => snapshots.id, { onDelete: "cascade" }),
  priceMonthly: real("price_monthly"),
  priceAnnual: real("price_annual"),
  currency: text("currency"),
  interval: text("interval"), // month | year | one_time | unknown
  hasFreeTrial: boolean("has_free_trial"),
  isFreePlan: boolean("is_free_plan").notNull().default(false),
  discountLabel: text("discount_label"),
  features: jsonb("features").$type<string[]>().notNull().default([]),
  imageUrl: text("image_url"), // image the page declared at this capture
  thumbKey: text("thumb_key"), // stored thumbnail, part of this version's history
  availability: text("availability"), // InStock | OutOfStock, only when the page declares it
  thumbBytes: integer("thumb_bytes"), // size of the stored thumbnail, for the storage line
  capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("pricinghist_plan_idx").on(t.planId, t.capturedAt)]);

export const productChanges = pgTable("product_change", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  competitorId: uuid("competitor_id").notNull().references(() => competitors.id, { onDelete: "cascade" }),
  planId: uuid("plan_id").references(() => pricingPlans.id, { onDelete: "cascade" }),
  changeType: text("change_type").notNull(), // added | removed | price_up | price_down | features_changed | trial_changed
  summary: text("summary").notNull(),
  previousValue: jsonb("previous_value"),
  newValue: jsonb("new_value"),
  snapshotId: uuid("snapshot_id").references(() => snapshots.id, { onDelete: "set null" }),
  thumbKey: text("thumb_key"), // product photo at the time of the change
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("productchange_ws_idx").on(t.workspaceId, t.createdAt),
  index("productchange_comp_idx").on(t.competitorId, t.createdAt),
]);

export const extractedFeatures = pgTable("extracted_feature", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  competitorId: uuid("competitor_id").notNull().references(() => competitors.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  firstSeenSnapshotId: uuid("first_seen_snapshot_id").references(() => snapshots.id, { onDelete: "set null" }),
  lastSeenSnapshotId: uuid("last_seen_snapshot_id").references(() => snapshots.id, { onDelete: "set null" }),
  currentlyPresent: boolean("currently_present").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("feature_comp_idx").on(t.competitorId)]);

// ---------- AI ----------
export const aiInsights = pgTable("ai_insight", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  changeId: uuid("change_id").references(() => detectedChanges.id, { onDelete: "cascade" }),
  type: insightTypeEnum("type").notNull(),
  summary: text("summary").notNull(),
  observedFacts: jsonb("observed_facts").$type<string[]>().notNull().default([]),
  interpretation: jsonb("interpretation").$type<Record<string, unknown>>().notNull().default({}),
  confidence: real("confidence"),
  provider: text("provider"),
  model: text("model"),
  tokensInput: integer("tokens_input"),
  tokensOutput: integer("tokens_output"),
  costUsd: real("cost_usd"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("insight_ws_idx").on(t.workspaceId, t.createdAt)]);

export const aiConversations = pgTable("ai_conversation", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id),
  title: text("title"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("convo_ws_idx").on(t.workspaceId)]);

export const aiMessages = pgTable("ai_message", {
  id: uuid("id").defaultRandom().primaryKey(),
  conversationId: uuid("conversation_id").notNull().references(() => aiConversations.id, { onDelete: "cascade" }),
  role: text("role").notNull(), // user | assistant
  content: text("content").notNull(),
  citations: jsonb("citations").$type<{ kind: string; id: string; label: string; tag?: string }[]>().notNull().default([]),
  tokensInput: integer("tokens_input"),
  tokensOutput: integer("tokens_output"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("msg_convo_idx").on(t.conversationId, t.createdAt)]);

// ---------- Reports ----------
export const reports = pgTable("report", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  kind: reportKindEnum("kind").notNull(),
  title: text("title").notNull(),
  periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
  periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
  content: jsonb("content").$type<Record<string, unknown>>().notNull().default({}),
  whiteLabel: jsonb("white_label").$type<{ brandName?: string; logoUrl?: string; accentColor?: string }>(),
  createdBy: text("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("report_ws_idx").on(t.workspaceId, t.createdAt)]);

// ---------- Notifications ----------
export const notifications = pgTable("notification", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  channel: notificationChannelEnum("channel").notNull().default("in_app"),
  title: text("title").notNull(),
  body: text("body").notNull(),
  changeId: uuid("change_id").references(() => detectedChanges.id, { onDelete: "set null" }),
  dedupKey: text("dedup_key"),
  readAt: timestamp("read_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("notif_user_idx").on(t.userId, t.createdAt),
  uniqueIndex("notif_dedup_idx").on(t.userId, t.channel, t.dedupKey),
]);

export const notificationPreferences = pgTable("notification_preference", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  channel: notificationChannelEnum("channel").notNull(),
  competitorId: uuid("competitor_id").references(() => competitors.id, { onDelete: "cascade" }),
  pageId: uuid("page_id").references(() => monitoredPages.id, { onDelete: "cascade" }),
  category: changeCategoryEnum("category"),
  minImportance: integer("min_importance").notNull().default(0),
  digest: text("digest").notNull().default("instant"), // instant | daily | weekly | monthly | off
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("notifpref_user_idx").on(t.userId)]);

// ---------- Integrations ----------
export const integrations = pgTable("integration", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // slack | webhook
  name: text("name").notNull(),
  config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("integration_ws_idx").on(t.workspaceId)]);

// ---------- Billing ----------
export const planDefinitions = pgTable("plan_definition", {
  id: text("id").primaryKey(), // starter | growth | agency | enterprise
  name: text("name").notNull(),
  priceMonthlyUsd: real("price_monthly_usd").notNull(),
  maxCompetitors: integer("max_competitors").notNull(),
  maxPages: integer("max_pages").notNull(),
  minFrequency: monitorFrequencyEnum("min_frequency").notNull(),
  historyDays: integer("history_days").notNull(),
  features: jsonb("features").$type<string[]>().notNull().default([]),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const subscriptions = pgTable("subscription", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }).unique(),
  planId: text("plan_id").notNull().references(() => planDefinitions.id),
  status: subscriptionStatusEnum("status").notNull().default("trialing"),
  provider: billingProviderEnum("provider").notNull().default("none"),
  providerCustomerId: text("provider_customer_id"),
  providerSubscriptionId: text("provider_subscription_id"),
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const usageRecords = pgTable("usage_record", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
  kind: text("kind").notNull(), // crawl | screenshot | ai_tokens | storage_bytes
  quantity: bigint("quantity", { mode: "number" }).notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("usage_ws_idx").on(t.workspaceId, t.periodStart)]);

export const billingEvents = pgTable("billing_event", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "set null" }),
  provider: billingProviderEnum("provider").notNull(),
  providerEventId: text("provider_event_id").notNull().unique(), // idempotency key
  type: text("type").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------- Audit ----------
export const auditLogs = pgTable("audit_log", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  targetType: text("target_type"),
  targetId: text("target_id"),
  detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
  ipAddress: text("ip_address"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("audit_ws_idx").on(t.workspaceId, t.createdAt)]);

// ---------- Local queue (dev fallback when no Redis) ----------
export const queueJobs = pgTable("queue_job", {
  id: uuid("id").defaultRandom().primaryKey(),
  queue: text("queue").notNull(),
  type: jobTypeEnum("type").notNull(),
  status: jobStatusEnum("status").notNull().default("queued"),
  priority: integer("priority").notNull().default(100),
  runAt: timestamp("run_at", { withTimezone: true }).notNull().defaultNow(),
  lockedBy: text("locked_by"),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(4),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("queuejob_poll_idx").on(t.queue, t.status, t.priority, t.runAt)]);
