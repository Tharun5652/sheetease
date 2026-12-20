// D1 schema (Drizzle). The first block is Better Auth's (with the admin plugin's fields and
// SheetEase profile fields); the rest is SheetEase's own. Private workbook data is NOT stored
// here unless the user turns on sync for a workbook.
import { sql } from 'drizzle-orm'
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

const ts = (name: string) => integer(name, { mode: 'timestamp_ms' })
const now = sql`(cast(unixepoch('subsecond') * 1000 as integer))`

// ── Better Auth ──────────────────────────────────────────────────────────────
export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  image: text('image'),
  createdAt: ts('created_at').notNull().default(now),
  updatedAt: ts('updated_at').notNull().default(now),
  // admin plugin
  role: text('role').default('user'),
  banned: integer('banned', { mode: 'boolean' }).default(false),
  banReason: text('ban_reason'),
  banExpires: ts('ban_expires'),
  // SheetEase profile
  businessName: text('business_name'),
  language: text('language'),
  lastSeenAt: ts('last_seen_at'),
})

export const session = sqliteTable('session', {
  id: text('id').primaryKey(),
  expiresAt: ts('expires_at').notNull(),
  token: text('token').notNull().unique(),
  createdAt: ts('created_at').notNull().default(now),
  updatedAt: ts('updated_at').notNull().default(now),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  impersonatedBy: text('impersonated_by'),
}, (t) => [index('session_user_idx').on(t.userId)])

export const account = sqliteTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: ts('access_token_expires_at'),
  refreshTokenExpiresAt: ts('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  createdAt: ts('created_at').notNull().default(now),
  updatedAt: ts('updated_at').notNull().default(now),
}, (t) => [index('account_user_idx').on(t.userId)])

export const verification = sqliteTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: ts('expires_at').notNull(),
  createdAt: ts('created_at').notNull().default(now),
  updatedAt: ts('updated_at').notNull().default(now),
}, (t) => [index('verification_identifier_idx').on(t.identifier)])

export const rateLimit = sqliteTable('rate_limit', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: integer('last_request').notNull(),
})

// ── Usage analytics (opt-in, no content) ─────────────────────────────────────
/** One row per installation (a random id made by the app, not a fingerprint). */
export const installation = sqliteTable('installation', {
  id: text('id').primaryKey(),
  userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
  platform: text('platform'), // e.g. "android-chrome", "windows-edge"
  standalone: integer('standalone', { mode: 'boolean' }).default(false), // installed as an app
  appVersion: text('app_version'),
  firstSeenAt: ts('first_seen_at').notNull().default(now),
  lastSeenAt: ts('last_seen_at').notNull().default(now),
  projectCount: integer('project_count').default(0),
}, (t) => [index('installation_last_seen_idx').on(t.lastSeenAt), index('installation_user_idx').on(t.userId)])

/** Daily counters: one row per installation, day and event name. Event names come from a fixed list. */
export const usageDaily = sqliteTable('usage_daily', {
  installationId: text('installation_id').notNull(),
  day: text('day').notNull(), // YYYY-MM-DD (UTC)
  event: text('event').notNull(),
  count: integer('count').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.installationId, t.day, t.event] }), index('usage_day_idx').on(t.day, t.event)])

// ── Admin controls ───────────────────────────────────────────────────────────
export const featureFlag = sqliteTable('feature_flag', {
  key: text('key').primaryKey(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  audience: text('audience').notNull().default('everyone'), // everyone | registered | admins
  message: text('message'),
  updatedAt: ts('updated_at').notNull().default(now),
  updatedBy: text('updated_by'),
})

export const announcement = sqliteTable('announcement', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  tone: text('tone').notNull().default('info'), // info | success | warning
  audience: text('audience').notNull().default('everyone'),
  startsAt: ts('starts_at').notNull().default(now),
  endsAt: ts('ends_at'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: ts('created_at').notNull().default(now),
  createdBy: text('created_by'),
})

export const auditLog = sqliteTable('audit_log', {
  id: text('id').primaryKey(),
  actorId: text('actor_id'),
  actorEmail: text('actor_email'),
  action: text('action').notNull(),
  target: text('target'),
  detail: text('detail'),
  ip: text('ip'),
  at: ts('at').notNull().default(now),
}, (t) => [index('audit_at_idx').on(t.at)])

// ── Feedback, bugs, feature voting ───────────────────────────────────────────
export const feedback = sqliteTable('feedback', {
  id: text('id').primaryKey(),
  kind: text('kind').notNull(), // bug | idea | praise | other | rating
  title: text('title'),
  message: text('message').notNull(),
  steps: text('steps'),
  expected: text('expected'),
  actual: text('actual'),
  severity: text('severity'), // low | medium | high | critical
  rating: integer('rating'), // 1–5 for kind = rating
  /** Browser, screen and app details; only when the tester ticks the consent box. */
  device: text('device'),
  /** Optional compressed screenshot (data URL, ≤ 300 KB) the tester chose to attach. */
  screenshot: text('screenshot'),
  contactEmail: text('contact_email'),
  userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
  installationId: text('installation_id'),
  appVersion: text('app_version'),
  platform: text('platform'),
  page: text('page'),
  status: text('status').notNull().default('new'), // new | investigating | in-progress | fixed | retest | closed
  priority: text('priority').default('normal'),
  adminNote: text('admin_note'),
  createdAt: ts('created_at').notNull().default(now),
  updatedAt: ts('updated_at').notNull().default(now),
}, (t) => [index('feedback_status_idx').on(t.status, t.createdAt)])

// ── Beta programme: changelog, known issues and roadmap entries ─────────────
export const betaNote = sqliteTable('beta_note', {
  id: text('id').primaryKey(),
  kind: text('kind').notNull(), // changelog | known-issue | roadmap
  title: text('title').notNull(),
  body: text('body'),
  version: text('version'),
  status: text('status'), // roadmap: planned | building | shipped; known-issue: open | fixed
  published: integer('published', { mode: 'boolean' }).notNull().default(true),
  createdAt: ts('created_at').notNull().default(now),
  updatedAt: ts('updated_at').notNull().default(now),
}, (t) => [index('beta_note_kind_idx').on(t.kind, t.createdAt)])

export const featureRequest = sqliteTable('feature_request', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description'),
  status: text('status').notNull().default('open'), // open | planned | building | done | declined | pending
  authorId: text('author_id').references(() => user.id, { onDelete: 'set null' }),
  votes: integer('votes').notNull().default(0),
  createdAt: ts('created_at').notNull().default(now),
})

export const featureVote = sqliteTable('feature_vote', {
  requestId: text('request_id').notNull().references(() => featureRequest.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  createdAt: ts('created_at').notNull().default(now),
}, (t) => [primaryKey({ columns: [t.requestId, t.userId] })])

// ── Community templates (structure only — never records) ─────────────────────
export const communityTemplate = sqliteTable('community_template', {
  id: text('id').primaryKey(),
  authorId: text('author_id').references(() => user.id, { onDelete: 'set null' }),
  authorName: text('author_name'),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('Other'),
  language: text('language').notNull().default('en'),
  emoji: text('emoji'),
  definition: text('definition').notNull(), // JSON: sheets → columns (names, types, options, rules, formulas)
  status: text('status').notNull().default('pending'), // pending | approved | rejected
  rejectReason: text('reject_reason'),
  votes: integer('votes').notNull().default(0),
  installs: integer('installs').notNull().default(0),
  createdAt: ts('created_at').notNull().default(now),
  updatedAt: ts('updated_at').notNull().default(now),
}, (t) => [index('template_status_idx').on(t.status, t.votes)])

export const templateVote = sqliteTable('template_vote', {
  templateId: text('template_id').notNull().references(() => communityTemplate.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  createdAt: ts('created_at').notNull().default(now),
}, (t) => [primaryKey({ columns: [t.templateId, t.userId] })])

// ── Optional sync and collaboration (only workbooks the user turns it on for) ─
export const syncedWorkbook = sqliteTable('synced_workbook', {
  id: text('id').primaryKey(), // the workbook id from the device
  ownerId: text('owner_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  data: text('data').notNull(), // JSON of the workbook without photos
  version: integer('version').notNull().default(1),
  bytes: integer('bytes').notNull().default(0),
  updatedAt: ts('updated_at').notNull().default(now),
  updatedBy: text('updated_by'),
}, (t) => [index('synced_owner_idx').on(t.ownerId)])

export const workbookMember = sqliteTable('workbook_member', {
  workbookId: text('workbook_id').notNull().references(() => syncedWorkbook.id, { onDelete: 'cascade' }),
  userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  role: text('role').notNull().default('editor'), // editor | viewer
  addedAt: ts('added_at').notNull().default(now),
}, (t) => [primaryKey({ columns: [t.workbookId, t.email] }), index('member_user_idx').on(t.userId), index('member_email_idx').on(t.email)])

// ── Phone as Excel Remote: short-lived WebRTC signalling rooms ───────────────
export const remoteRoom = sqliteTable('remote_room', {
  code: text('code').primaryKey(), // 6-character pairing code
  hostSecret: text('host_secret').notNull(),
  ownerId: text('owner_id').references(() => user.id, { onDelete: 'cascade' }),
  offer: text('offer'),
  answer: text('answer'),
  hostCandidates: text('host_candidates').notNull().default('[]'),
  guestCandidates: text('guest_candidates').notNull().default('[]'),
  createdAt: ts('created_at').notNull().default(now),
  expiresAt: ts('expires_at').notNull(),
}, (t) => [uniqueIndex('remote_code_idx').on(t.code)])

// ── Platform counters (Cost Shield) ──────────────────────────────────────────
/** Daily counters of the app's own cloud writes, used to pause cloud saves before the free plan runs out. */
export const platformCounter = sqliteTable('platform_counter', {
  day: text('day').notNull(),
  key: text('key').notNull(),
  n: integer('n').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.day, t.key] })])
