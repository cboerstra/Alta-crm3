import {
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
  boolean,
  decimal,
  double,
  json,
  date,
  uniqueIndex,
} from "drizzle-orm/mysql-core";

// ─── Users ───────────────────────────────────────────────────────────────────
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }).unique(),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  schedulingSlug: varchar("schedulingSlug", { length: 64 }),
  avatarUrl: text("avatarUrl"),
  phone: varchar("phone", { length: 32 }),
  passwordHash: text("passwordHash"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// ─── Two-factor auth (TOTP) ──────────────────────────────────────────────────
// secretEnc is AES-256-GCM ciphertext (see server/twoFactor.ts); backupCodeHashes
// holds keyed hashes of the unused one-time recovery codes.
export const userTwoFactor = mysqlTable("user_two_factor", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().unique(),
  secretEnc: text("secretEnc").notNull(),
  enabled: boolean("enabled").default(false).notNull(),
  backupCodeHashes: json("backupCodeHashes").$type<string[]>(),
  lastUsedStep: int("lastUsedStep"),
  enabledAt: timestamp("enabledAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type UserTwoFactor = typeof userTwoFactor.$inferSelect;

// ─── Integrations (Zoom, Google Calendar) ────────────────────────────────────
export const integrations = mysqlTable("integrations", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  provider: mysqlEnum("provider", ["zoom", "google_calendar", "twilio", "gmail"]).notNull(),
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  tokenExpiresAt: timestamp("tokenExpiresAt"),
  accountId: varchar("accountId", { length: 256 }),
  accountEmail: varchar("accountEmail", { length: 320 }),
  metadata: json("metadata"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Integration = typeof integrations.$inferSelect;

// ─── Webinars ─────────────────────────────────────────────────────────────────
export const webinars = mysqlTable("webinars", {
  id: int("id").autoincrement().primaryKey(),
  createdBy: int("createdBy").notNull(),
  title: varchar("title", { length: 512 }).notNull(),
  description: text("description"),
  scheduledAt: timestamp("scheduledAt").notNull(),
  durationMinutes: int("durationMinutes").default(60),
  zoomWebinarId: varchar("zoomWebinarId", { length: 256 }),
  zoomJoinUrl: text("zoomJoinUrl"),
  zoomStartUrl: text("zoomStartUrl"),
  replayUrl: text("replayUrl"),
  googleCalendarEventId: varchar("googleCalendarEventId", { length: 256 }),
  // Link to auto-created landing page
  landingPageId: int("landingPageId"),
  status: mysqlEnum("status", ["draft", "scheduled", "live", "completed", "cancelled"]).default("draft").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Webinar = typeof webinars.$inferSelect;
export type InsertWebinar = typeof webinars.$inferInsert;

// ─── Webinar Sessions (multiple dates for a webinar) ─────────────────────────
export const webinarSessions = mysqlTable("webinar_sessions", {
  id: int("id").autoincrement().primaryKey(),
  webinarId: int("webinarId").notNull(),
  sessionDate: timestamp("sessionDate").notNull(),
  durationMinutes: int("durationMinutes").default(60),
  maxAttendees: int("maxAttendees"),
  zoomWebinarId: varchar("zoomWebinarId", { length: 256 }),
  zoomJoinUrl: text("zoomJoinUrl"),
  zoomStartUrl: text("zoomStartUrl"),
  replayUrl: text("replayUrl"),
  label: varchar("label", { length: 256 }), // e.g. "Morning Session", "Evening Session"
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type WebinarSession = typeof webinarSessions.$inferSelect;
export type InsertWebinarSession = typeof webinarSessions.$inferInsert;

// ─── Agent Contacts (uploaded real estate agent database) ────────────────────
export const agentContacts = mysqlTable("agent_contacts", {
  id: int("id").autoincrement().primaryKey(),
  firstName: varchar("firstName", { length: 128 }).notNull(),
  lastName: varchar("lastName", { length: 128 }).notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  phone: varchar("phone", { length: 32 }),
  brokerage: varchar("brokerage", { length: 256 }),
  licenseNumber: varchar("licenseNumber", { length: 64 }),
  city: varchar("city", { length: 128 }),
  state: varchar("state", { length: 2 }).default("UT"),
  tags: json("tags"),
  optedOut: boolean("optedOut").default(false).notNull(),
  optOutDate: timestamp("optOutDate"),
  importBatch: varchar("importBatch", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type AgentContact = typeof agentContacts.$inferSelect;
export type InsertAgentContact = typeof agentContacts.$inferInsert;

// ─── Mortgage Clients (past client database for email campaigns) ────────────
export const mortgageClients = mysqlTable("mortgage_clients", {
  id: int("id").autoincrement().primaryKey(),
  firstName: varchar("firstName", { length: 128 }).notNull(),
  lastName: varchar("lastName", { length: 128 }).notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  phone: varchar("phone", { length: 32 }),
  address: varchar("address", { length: 512 }),
  city: varchar("city", { length: 128 }),
  state: varchar("state", { length: 2 }).default("UT"),
  zipCode: varchar("zipCode", { length: 10 }),
  loanType: varchar("loanType", { length: 64 }),
  closingDate: date("closingDate"),
  loanAmount: decimal("loanAmount", { precision: 12, scale: 2 }),
  tags: json("tags"),
  optedOut: boolean("optedOut").default(false).notNull(),
  optOutDate: timestamp("optOutDate"),
  importBatch: varchar("importBatch", { length: 64 }),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type MortgageClient = typeof mortgageClients.$inferSelect;
export type InsertMortgageClient = typeof mortgageClients.$inferInsert;

// ─── Email Campaigns (batch sends to agent contacts or mortgage clients) ────
export const emailCampaigns = mysqlTable("email_campaigns", {
  id: int("id").autoincrement().primaryKey(),
  createdBy: int("createdBy").notNull(),
  audience: mysqlEnum("audience", ["re_agent", "past_mortgage", "prospective_mortgage", "prospective_re_client"]).default("re_agent").notNull(),
  name: varchar("name", { length: 256 }).notNull(),
  subject: varchar("subject", { length: 512 }).notNull(),
  bodyHtml: text("bodyHtml").notNull(),
  fromName: varchar("fromName", { length: 128 }).default("Scott Boerstra"),
  landingPageId: int("landingPageId"),
  // Filter criteria for selecting recipients
  filterTags: json("filterTags"),
  filterBrokerage: varchar("filterBrokerage", { length: 256 }),
  filterCity: varchar("filterCity", { length: 128 }),
  filterState: varchar("filterState", { length: 2 }),
  // Batch settings
  batchSize: int("batchSize").default(50).notNull(),
  batchDelayMinutes: int("batchDelayMinutes").default(15).notNull(),
  // Campaign state
  status: mysqlEnum("status", ["draft", "scheduled", "sending", "paused", "completed", "cancelled"]).default("draft").notNull(),
  scheduledAt: timestamp("scheduledAt"),
  startedAt: timestamp("startedAt"),
  completedAt: timestamp("completedAt"),
  totalRecipients: int("totalRecipients").default(0),
  totalSent: int("totalSent").default(0),
  totalOpened: int("totalOpened").default(0),
  totalClicked: int("totalClicked").default(0),
  totalBounced: int("totalBounced").default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type EmailCampaign = typeof emailCampaigns.$inferSelect;
export type InsertEmailCampaign = typeof emailCampaigns.$inferInsert;

// ─── Campaign Recipients (per-contact send tracking) ─────────────────────────
export const campaignRecipients = mysqlTable("campaign_recipients", {
  id: int("id").autoincrement().primaryKey(),
  campaignId: int("campaignId").notNull(),
  agentContactId: int("agentContactId"),
  mortgageClientId: int("mortgageClientId"),
  leadId: int("leadId"),
  status: mysqlEnum("status", ["pending", "sent", "opened", "clicked", "bounced", "unsubscribed"]).default("pending").notNull(),
  sentAt: timestamp("sentAt"),
  openedAt: timestamp("openedAt"),
  clickedAt: timestamp("clickedAt"),
  trackingId: varchar("trackingId", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type CampaignRecipient = typeof campaignRecipients.$inferSelect;
export type InsertCampaignRecipient = typeof campaignRecipients.$inferInsert;

// ─── Landing Pages ────────────────────────────────────────────────────────────
export const landingPages = mysqlTable("landing_pages", {
  id: int("id").autoincrement().primaryKey(),
  createdBy: int("createdBy").notNull(),
  title: varchar("title", { length: 512 }).notNull(),
  slug: varchar("slug", { length: 128 }).notNull().unique(),
  // Page type: what audience this landing page targets
  pageType: mysqlEnum("pageType", ["re_agent", "past_mortgage", "prospective_mortgage", "prospective_re_client"]).default("prospective_mortgage").notNull(),
  // Purpose: webinar registration, advertising/lead capture, or searching a base page's homes
  purpose: mysqlEnum("purpose", ["webinar", "advertising", "home_search"]).default("advertising").notNull(),
  // Which domain hosts this page
  /** property_pages.id whose homes a "home_search" page shows. */
  basePageId: int("basePageId"),
  /** websites.siteKey of the domain this page is served on. */
  hostSite: varchar("hostSite", { length: 64 }).default("altamortgagecrm").notNull(),
  headline: text("headline"),
  subheadline: text("subheadline"),
  ctaText: varchar("ctaText", { length: 256 }),
  campaignTag: varchar("campaignTag", { length: 128 }),
  sourceTag: varchar("sourceTag", { length: 128 }),
  webinarId: int("webinarId"),
  isActive: boolean("isActive").default(true).notNull(),
  customCss: text("customCss"),
  backgroundImageUrl: text("backgroundImageUrl"),
  accentColor: varchar("accentColor", { length: 16 }).default("#C9A84C"),
  textColor: varchar("textColor", { length: 16 }).default("#FFFFFF"),
  // NEW: Artwork / hero image uploaded by host
  artworkUrl: text("artworkUrl"),
  // NEW: Standalone HTML background uploaded for the landing page
  backgroundHtmlUrl: text("backgroundHtmlUrl"),
  // NEW: Background image focal point position (CSS object-position value)
  artworkPosition: varchar("artworkPosition", { length: 64 }).default("center"),
  // NEW: Configurable form fields (JSON array of enabled fields)
  // e.g. ["firstName","lastName","email","phone","sessionSelect","optIn"]
  enabledFields: json("enabledFields"),
  // NEW: Opt-in consent label text
  optInLabel: text("optInLabel"),
  // NEW: Whether opt-in checkbox is shown
  showOptIn: boolean("showOptIn").default(true),
  // NEW: Confirmation email settings
  confirmationEmailSubject: varchar("confirmationEmailSubject", { length: 512 }),
  confirmationEmailBody: text("confirmationEmailBody"),
  // NEW: PDF attachment URL for confirmation email
  confirmationPdfUrl: text("confirmationPdfUrl"),
  // NEW: Body text / description for the landing page
  bodyText: text("bodyText"),
  // NEW: Background overlay opacity (0.0 = fully transparent, 1.0 = fully opaque dark overlay)
  bgOverlayOpacity: decimal("bgOverlayOpacity", { precision: 3, scale: 2 }).default("0.50"),
  // NEW: Logo size in pixels (height). Default 64px.
  logoSize: int("logoSize").default(64),
  // NEW: Show logo overlaid on top of the HTML background (above the iframe)
  logoOnHtmlBackground: boolean("logoOnHtmlBackground").default(false),
  // NEW: Embed the registration form directly into the HTML background template
  formEmbedded: boolean("formEmbedded").default(false),

  // Whether the CRM lead-capture form is rendered at all. Off = an uploaded
  // HTML page is shown exactly as uploaded and submissions are refused.
  formEnabled: boolean("formEnabled").default(true).notNull(),
  // Whether the 10DLC SMS-consent checkbox accompanies the phone field. Off =
  // phone is still collected but no consent is asked and no opt-in text is sent.
  smsConsentEnabled: boolean("smsConsentEnabled").default(true).notNull(),
  // Tracking snippets (Meta pixel, Google tag, ...) injected into <head> on
  // the public page only. Staff-entered, so treated as trusted markup.
  headScripts: text("headScripts"),


  // ─── Tracking / attribution ───────────────────────────────────────────────
  // Template this page was stamped out from (null for hand-built pages)
  templateId: int("templateId"),
  // Ad campaign that owns this page — drives the "one campaign, one page" wiring
  adCampaignId: int("adCampaignId"),
  // Per-page pixel override; falls back to the global meta_settings pixel
  metaPixelId: varchar("metaPixelId", { length: 64 }),
  trackingEnabled: boolean("trackingEnabled").default(true),
  capiEnabled: boolean("capiEnabled").default(true),
  // Meta standard event fired on submit
  conversionEventName: varchar("conversionEventName", { length: 64 }).default("Lead"),
  // Estimated value reported with the conversion event
  conversionValue: decimal("conversionValue", { precision: 12, scale: 2 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type LandingPage = typeof landingPages.$inferSelect;
export type InsertLandingPage = typeof landingPages.$inferInsert;

// ─── Leads ────────────────────────────────────────────────────────────────────
export const leads = mysqlTable("leads", {
  id: int("id").autoincrement().primaryKey(),
  firstName: varchar("firstName", { length: 128 }).notNull(),
  lastName: varchar("lastName", { length: 128 }).notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  phone: varchar("phone", { length: 32 }),
  source: varchar("source", { length: 128 }),
  campaign: varchar("campaign", { length: 128 }),
  landingPageId: int("landingPageId"),
  /** What the lead wants; null until someone or something says. */
  leadType: mysqlEnum("leadType", ["real_estate", "mortgage"]),
  assignedTo: int("assignedTo"),
  stage: mysqlEnum("stage", [
    "new_lead",
    "registered",
    "attended",
    "no_show",
    "consultation_booked",
    "under_contract",
    "closed",
  ]).default("new_lead").notNull(),
  score: int("score").default(0),
  scoreReason: text("scoreReason"),
  scoredAt: timestamp("scoredAt"),
  smsConsent: boolean("smsConsent").default(false),
  // NEW: Opt-in / contact consent from landing page
  contactOptIn: boolean("contactOptIn").default(false),
  webinarId: int("webinarId"),
  // NEW: Selected webinar session
  webinarSessionId: int("webinarSessionId"),
  zoomRegistrantId: varchar("zoomRegistrantId", { length: 256 }),
  zoomJoinUrl: text("zoomJoinUrl"),
  attendanceStatus: mysqlEnum("attendanceStatus", ["registered", "attended", "no_show"]),
  consultationBookedAt: timestamp("consultationBookedAt"),
  googleCalendarEventId: varchar("googleCalendarEventId", { length: 256 }),
  dealValue: decimal("dealValue", { precision: 12, scale: 2 }),
  dealClosedAt: timestamp("dealClosedAt"),
  quickNote: text("quickNote"),

  // ─── Attribution ──────────────────────────────────────────────────────────
  // Captured once, at first touch, and never overwritten. Six months from now
  // this is what tells you which ad produced a closed loan.
  adCampaignId: int("adCampaignId"),
  utmSource: varchar("utmSource", { length: 128 }),
  utmMedium: varchar("utmMedium", { length: 128 }),
  utmCampaign: varchar("utmCampaign", { length: 128 }),
  utmContent: varchar("utmContent", { length: 128 }),
  utmTerm: varchar("utmTerm", { length: 128 }),
  // Meta click + browser identifiers (required for good Conversions API matching)
  fbclid: varchar("fbclid", { length: 512 }),
  fbc: varchar("fbc", { length: 512 }),
  fbp: varchar("fbp", { length: 128 }),
  gclid: varchar("gclid", { length: 512 }),
  // Meta ad hierarchy, resolved from the click parameters
  metaCampaignId: varchar("metaCampaignId", { length: 64 }),
  metaCampaignName: varchar("metaCampaignName", { length: 256 }),
  metaAdsetId: varchar("metaAdsetId", { length: 64 }),
  metaAdsetName: varchar("metaAdsetName", { length: 256 }),
  metaAdId: varchar("metaAdId", { length: 64 }),
  metaAdName: varchar("metaAdName", { length: 256 }),
  metaPlacement: varchar("metaPlacement", { length: 128 }),
  // Raw context of the visit
  landingUrl: text("landingUrl"),
  referrerUrl: text("referrerUrl"),
  clientIpAddress: varchar("clientIpAddress", { length: 64 }),
  clientUserAgent: text("clientUserAgent"),
  attributionCapturedAt: timestamp("attributionCapturedAt"),

  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Lead = typeof leads.$inferSelect;
export type InsertLead = typeof leads.$inferInsert;

// ─── Activity Log ─────────────────────────────────────────────────────────────
export const activityLog = mysqlTable("activity_log", {
  id: int("id").autoincrement().primaryKey(),
  leadId: int("leadId").notNull(),
  userId: int("userId"),
  type: mysqlEnum("type", [
    "note",
    "stage_change",
    "email_sent",
    "sms_sent",
    "sms_received",
    "webinar_registered",
    "webinar_attended",
    "webinar_no_show",
    "consultation_booked",
    "deal_created",
    "deal_updated",
    "score_updated",
    "call_logged",
    "confirmation_email",
    "system",
  ]).notNull(),
  title: varchar("title", { length: 512 }).notNull(),
  content: text("content"),
  metadata: json("metadata"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ActivityLog = typeof activityLog.$inferSelect;
export type InsertActivityLog = typeof activityLog.$inferInsert;

// ─── SMS Messages ─────────────────────────────────────────────────────────────
export const smsMessages = mysqlTable("sms_messages", {
  id: int("id").autoincrement().primaryKey(),
  leadId: int("leadId").notNull(),
  direction: mysqlEnum("direction", ["outbound", "inbound"]).notNull(),
  body: text("body").notNull(),
  status: mysqlEnum("status", ["queued", "sent", "delivered", "failed", "received"]).default("queued").notNull(),
  externalId: varchar("externalId", { length: 256 }),
  sentBy: int("sentBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type SmsMessage = typeof smsMessages.$inferSelect;

// ─── Email Reminders ──────────────────────────────────────────────────────────
// ─── SMS Reminders (scheduled outbound SMS) ──────────────────────────────────
export const smsReminders = mysqlTable("sms_reminders", {
  id: int("id").autoincrement().primaryKey(),
  leadId: int("leadId").notNull(),
  webinarId: int("webinarId").notNull(),
  type: mysqlEnum("type", [
    "reminder_24h",
    "reminder_1h",
    "reminder_10min",
  ]).notNull(),
  scheduledAt: timestamp("scheduledAt").notNull(),
  sentAt: timestamp("sentAt"),
  status: mysqlEnum("status", ["pending", "sent", "failed", "cancelled"]).default("pending").notNull(),
  body: text("body"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const emailReminders = mysqlTable("email_reminders", {
  id: int("id").autoincrement().primaryKey(),
  leadId: int("leadId").notNull(),
  webinarId: int("webinarId").notNull(),
  type: mysqlEnum("type", [
    "registration_confirmation",
    "reminder_24h",
    "reminder_1h",
    "reminder_10min",
    "no_show_followup",
  ]).notNull(),
  scheduledAt: timestamp("scheduledAt").notNull(),
  sentAt: timestamp("sentAt"),
  status: mysqlEnum("status", ["pending", "sent", "failed", "cancelled"]).default("pending").notNull(),
  subject: varchar("subject", { length: 512 }),
  body: text("body"),
  // NEW: PDF attachment URL for confirmation emails
  attachmentUrl: text("attachmentUrl"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type EmailReminder = typeof emailReminders.$inferSelect;

// ─── Deals ────────────────────────────────────────────────────────────────────
export const deals = mysqlTable("deals", {
  id: int("id").autoincrement().primaryKey(),
  leadId: int("leadId").notNull(),
  assignedTo: int("assignedTo"),
  title: varchar("title", { length: 512 }).notNull(),
  value: decimal("value", { precision: 12, scale: 2 }).notNull(),
  stage: mysqlEnum("stage", [
    "prospect",
    "qualified",
    "proposal",
    "negotiation",
    "closed_won",
    "closed_lost",
  ]).default("prospect").notNull(),
  propertyAddress: text("propertyAddress"),
  expectedCloseDate: timestamp("expectedCloseDate"),
  actualCloseDate: timestamp("actualCloseDate"),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Deal = typeof deals.$inferSelect;
export type InsertDeal = typeof deals.$inferInsert;

// ─── Scheduling: Availability ─────────────────────────────────────────────────
export const availability = mysqlTable("availability", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  dayOfWeek: int("dayOfWeek").notNull(),
  startTime: varchar("startTime", { length: 8 }).notNull(),
  endTime: varchar("endTime", { length: 8 }).notNull(),
  isActive: boolean("isActive").default(true).notNull(),
});

// ─── Scheduling: Bookings ─────────────────────────────────────────────────────
export const bookings = mysqlTable("bookings", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  leadId: int("leadId"),
  guestName: varchar("guestName", { length: 256 }).notNull(),
  guestEmail: varchar("guestEmail", { length: 320 }).notNull(),
  guestPhone: varchar("guestPhone", { length: 32 }),
  scheduledAt: timestamp("scheduledAt").notNull(),
  durationMinutes: int("durationMinutes").default(30),
  notes: text("notes"),
  googleCalendarEventId: varchar("googleCalendarEventId", { length: 256 }),
  status: mysqlEnum("status", ["confirmed", "cancelled", "completed"]).default("confirmed").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Booking = typeof bookings.$inferSelect;
export type InsertBooking = typeof bookings.$inferInsert;

// ─── Media Library (Corporate Logos & Images) ───────────────────────────────
export const mediaLibrary = mysqlTable("media_library", {
  id: int("id").autoincrement().primaryKey(),
  uploadedBy: int("uploadedBy").notNull(),
  fileName: varchar("fileName", { length: 512 }).notNull(),
  fileUrl: text("fileUrl").notNull(),
  fileKey: text("fileKey").notNull(),
  fileType: mysqlEnum("fileType", ["logo", "image", "background", "other", "video"]).default("image").notNull(),
  mimeType: varchar("mimeType", { length: 128 }),
  fileSize: int("fileSize"),
  label: varchar("label", { length: 256 }),
  /** media_folders.id; null = not filed in a folder. */
  folderId: int("folderId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type MediaItem = typeof mediaLibrary.$inferSelect;

/**
 * Folders in the media library. "shared" holds brand assets every campaign uses,
 * "campaign" folders are made automatically, one per ad campaign, and "custom"
 * folders are whatever staff create.
 */
export const mediaFolders = mysqlTable("media_folders", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 256 }).notNull(),
  kind: mysqlEnum("kind", ["shared", "campaign", "custom"]).default("custom").notNull(),
  adCampaignId: int("adCampaignId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type MediaFolder = typeof mediaFolders.$inferSelect;
export type InsertMediaItem = typeof mediaLibrary.$inferInsert;

// ─── Pending Invites ─────────────────────────────────────────────────────────
export const pendingInvites = mysqlTable("pending_invites", {
  id: int("id").autoincrement().primaryKey(),
  email: varchar("email", { length: 320 }).notNull(),
  name: text("name"),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  token: varchar("token", { length: 128 }).notNull().unique(),
  invitedBy: int("invitedBy").notNull(),
  acceptedAt: timestamp("acceptedAt"),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type PendingInvite = typeof pendingInvites.$inferSelect;
export type InsertPendingInvite = typeof pendingInvites.$inferInsert;

// ─── Landing Page Media (many-to-many: foreground logos/images per landing page) ─
export const landingPageMedia = mysqlTable("landing_page_media", {
  id: int("id").autoincrement().primaryKey(),
  landingPageId: int("landingPageId").notNull(),
  mediaId: int("mediaId").notNull(),
  placement: mysqlEnum("placement", ["foreground_logo", "foreground_image", "background"]).default("foreground_logo").notNull(),
  sortOrder: int("sortOrder").default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type LandingPageMedia = typeof landingPageMedia.$inferSelect;

// ─── SMS Templates ────────────────────────────────────────────────────────────
export const smsTemplates = mysqlTable("sms_templates", {
  id: int("id").autoincrement().primaryKey(),
  trigger: mysqlEnum("trigger", [
    "new_lead",
    "registered",
    "reminder_24h",
    "reminder_1h",
    "reminder_10min",
    "attended",
    "no_show",
    "consultation_booked",
    "under_contract",
    "deal_closed",
  ]).notNull(),
  contactType: mysqlEnum("contactType", [
    "re_agent",
    "re_client",
    "re_webinar",
    "mortgage_client",
    "mortgage_prospect",
    "mortgage_webinar",
  ]).default("mortgage_prospect").notNull(),
  fromDomain: mysqlEnum("fromDomain", [
    "altamortgagecrm",
    "freehomesearchutah",
  ]).default("altamortgagecrm").notNull(),
  body: text("body").notNull(),
  emailSubject: varchar("emailSubject", { length: 512 }),
  sendOffsetMinutes: int("sendOffsetMinutes"),
  smsBody: text("smsBody"),
  isActive: boolean("isActive").default(true).notNull(),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type SmsTemplate = typeof smsTemplates.$inferSelect;
export type InsertSmsTemplate = typeof smsTemplates.$inferInsert;

// ═══════════════════════════════════════════════════════════════════════════
// MARKETING ENGINE — Campaigns, Attribution, Automations
// ═══════════════════════════════════════════════════════════════════════════

// ─── Meta (Facebook/Instagram) account settings ──────────────────────────────
// Single-row configuration table holding the credentials the CRM uses to talk
// to Meta's Marketing API (campaign management) and Conversions API (server-side
// events). Kept separate from `integrations` because Meta needs many more
// fields than the generic OAuth shape.
export const metaSettings = mysqlTable("meta_settings", {
  id: int("id").autoincrement().primaryKey(),
  // Marketing API
  adAccountId: varchar("adAccountId", { length: 64 }),      // act_123456789
  businessId: varchar("businessId", { length: 64 }),
  pageId: varchar("pageId", { length: 64 }),                // Facebook Page used as the ad's identity
  instagramActorId: varchar("instagramActorId", { length: 64 }),
  accessToken: text("accessToken"),                          // system user token
  tokenExpiresAt: timestamp("tokenExpiresAt"),
  // Pixel / Conversions API
  pixelId: varchar("pixelId", { length: 64 }),
  capiAccessToken: text("capiAccessToken"),
  capiTestEventCode: varchar("capiTestEventCode", { length: 64 }),
  capiEnabled: boolean("capiEnabled").default(true).notNull(),
  pixelEnabled: boolean("pixelEnabled").default(true).notNull(),
  // Safety switch: when false, campaign pushes stay local (draft only)
  publishEnabled: boolean("publishEnabled").default(false).notNull(),
  apiVersion: varchar("apiVersion", { length: 16 }).default("v21.0").notNull(),
  lastVerifiedAt: timestamp("lastVerifiedAt"),
  lastVerifyError: text("lastVerifyError"),
  updatedBy: int("updatedBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type MetaSettings = typeof metaSettings.$inferSelect;
export type InsertMetaSettings = typeof metaSettings.$inferInsert;

// ─── AI provider (Claude or OpenAI) ─────────────────────────────────────────
// The key the CRM's AI features (campaign drafting, lead scoring) use. One row.
// When unset, invokeLLM falls back to the BUILT_IN_FORGE_* environment.
export const aiSettings = mysqlTable("ai_settings", {
  id: int("id").autoincrement().primaryKey(),
  provider: varchar("provider", { length: 32 }).default("anthropic").notNull(), // anthropic | openai
  apiKey: text("apiKey"),
  model: varchar("model", { length: 128 }),
  enabled: boolean("enabled").default(true).notNull(),
  lastVerifiedAt: timestamp("lastVerifiedAt"),
  lastError: text("lastError"),
  updatedBy: int("updatedBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type AiSettings = typeof aiSettings.$inferSelect;

// ─── Bulk email sender (Brevo or any SMTP relay) ─────────────────────────────
// Real-estate campaigns go out through this instead of Gmail, from the
// brokerage's own domain, at a daily pace the relay allows. One row.
export const bulkEmailSettings = mysqlTable("bulk_email_settings", {
  id: int("id").autoincrement().primaryKey(),
  host: varchar("host", { length: 255 }),
  port: int("port").default(587).notNull(),
  username: varchar("username", { length: 320 }),
  password: text("password"),                                // SMTP key; never sent to the browser
  fromEmail: varchar("fromEmail", { length: 320 }),
  fromName: varchar("fromName", { length: 128 }),
  replyTo: varchar("replyTo", { length: 320 }),
  dailyLimit: int("dailyLimit").default(290).notNull(),      // kept under the relay's cap
  enabled: boolean("enabled").default(false).notNull(),
  lastVerifiedAt: timestamp("lastVerifiedAt"),
  lastError: text("lastError"),
  updatedBy: int("updatedBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type BulkEmailSettings = typeof bulkEmailSettings.$inferSelect;

// ─── Meta Custom Audiences ───────────────────────────────────────────────────
// Who a retargeting ad set shows to or leaves out. `definition` says how the
// audience is built (see server/meta/audiences.ts); `metaAudienceId` is the
// audience in the ad account once created there.
export const metaAudiences = mysqlTable("meta_audiences", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  kind: mysqlEnum("kind", ["website", "crm_list"]).notNull(),
  definition: json("definition").notNull(),
  metaAudienceId: varchar("metaAudienceId", { length: 64 }),
  status: mysqlEnum("status", ["pending", "ready", "syncing", "error"]).default("pending").notNull(),
  /** Contacts sent on the last customer-list sync. */
  memberCount: int("memberCount"),
  /** Meta's size estimate; both null until Meta reports one. */
  sizeLow: int("sizeLow"),
  sizeHigh: int("sizeHigh"),
  lastSyncedAt: timestamp("lastSyncedAt"),
  lastError: text("lastError"),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type MetaAudience = typeof metaAudiences.$inferSelect;
export type InsertMetaAudience = typeof metaAudiences.$inferInsert;

// ─── Landing Page Templates ──────────────────────────────────────────────────
// Reusable, branded starting points ("home value", "grant", "refi"…). A campaign
// picks a template and the CRM stamps out a real landing page from it.
export const landingPageTemplates = mysqlTable("landing_page_templates", {
  id: int("id").autoincrement().primaryKey(),
  key: varchar("key", { length: 128 }).notNull().unique(),  // stable identifier, e.g. "home-value"
  name: varchar("name", { length: 256 }).notNull(),
  description: text("description"),
  category: mysqlEnum("category", [
    "home_value",
    "grant",
    "purchase",
    "refinance",
    "webinar",
    "general",
  ]).default("general").notNull(),
  // Default copy — merged into the new landing page, with {{placeholders}} resolved
  headline: text("headline"),
  subheadline: text("subheadline"),
  bodyText: text("bodyText"),
  ctaText: varchar("ctaText", { length: 256 }),
  // Multi-step flow definition (e.g. address → value → contact). JSON array of steps.
  steps: json("steps"),
  enabledFields: json("enabledFields"),
  accentColor: varchar("accentColor", { length: 16 }).default("#C9A84C"),
  textColor: varchar("textColor", { length: 16 }).default("#FFFFFF"),
  backgroundHtmlUrl: text("backgroundHtmlUrl"),
  artworkUrl: text("artworkUrl"),
  thumbnailUrl: text("thumbnailUrl"),
  confirmationEmailSubject: varchar("confirmationEmailSubject", { length: 512 }),
  confirmationEmailBody: text("confirmationEmailBody"),
  // Meta standard event this template reports on submit (Lead, CompleteRegistration…)
  conversionEventName: varchar("conversionEventName", { length: 64 }).default("Lead"),
  // System templates ship with the CRM and cannot be deleted
  isSystem: boolean("isSystem").default(false).notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type LandingPageTemplate = typeof landingPageTemplates.$inferSelect;
export type InsertLandingPageTemplate = typeof landingPageTemplates.$inferInsert;

// ─── Automation Sequences ────────────────────────────────────────────────────
export const automationSequences = mysqlTable("automation_sequences", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 256 }).notNull(),
  description: text("description"),
  // What puts a lead into this sequence
  triggerType: mysqlEnum("triggerType", [
    "campaign_lead",   // lead captured from a campaign's landing page
    "lead_created",    // any new lead
    "stage_change",    // lead moved into triggerValue stage
    "manual",          // enrolled by a user
  ]).default("campaign_lead").notNull(),
  triggerValue: varchar("triggerValue", { length: 128 }),
  isActive: boolean("isActive").default(true).notNull(),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type AutomationSequence = typeof automationSequences.$inferSelect;
export type InsertAutomationSequence = typeof automationSequences.$inferInsert;

export const automationSteps = mysqlTable("automation_steps", {
  id: int("id").autoincrement().primaryKey(),
  sequenceId: int("sequenceId").notNull(),
  stepOrder: int("stepOrder").default(0).notNull(),
  type: mysqlEnum("type", [
    "email",
    "sms",
    "call_task",
    "wait",
    "stage_change",
    "notify_owner",
  ]).notNull(),
  // Minutes to wait after the previous step before running this one
  delayMinutes: int("delayMinutes").default(0).notNull(),
  subject: varchar("subject", { length: 512 }),
  body: text("body"),
  // call_task
  taskTitle: varchar("taskTitle", { length: 512 }),
  taskNotes: text("taskNotes"),
  assignTo: int("assignTo"),
  // stage_change
  targetStage: varchar("targetStage", { length: 64 }),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type AutomationStep = typeof automationSteps.$inferSelect;
export type InsertAutomationStep = typeof automationSteps.$inferInsert;

export const automationEnrollments = mysqlTable("automation_enrollments", {
  id: int("id").autoincrement().primaryKey(),
  sequenceId: int("sequenceId").notNull(),
  leadId: int("leadId").notNull(),
  adCampaignId: int("adCampaignId"),
  status: mysqlEnum("status", ["active", "completed", "cancelled", "failed"]).default("active").notNull(),
  currentStepOrder: int("currentStepOrder").default(0).notNull(),
  nextRunAt: timestamp("nextRunAt"),
  lastError: text("lastError"),
  startedAt: timestamp("startedAt").defaultNow().notNull(),
  completedAt: timestamp("completedAt"),
});

export type AutomationEnrollment = typeof automationEnrollments.$inferSelect;
export type InsertAutomationEnrollment = typeof automationEnrollments.$inferInsert;

export const automationStepRuns = mysqlTable("automation_step_runs", {
  id: int("id").autoincrement().primaryKey(),
  enrollmentId: int("enrollmentId").notNull(),
  stepId: int("stepId").notNull(),
  leadId: int("leadId").notNull(),
  status: mysqlEnum("status", ["sent", "skipped", "failed"]).notNull(),
  detail: text("detail"),
  ranAt: timestamp("ranAt").defaultNow().notNull(),
});

export type AutomationStepRun = typeof automationStepRuns.$inferSelect;

// ─── Tasks (call tasks produced by automations, worked by loan officers) ─────
export const tasks = mysqlTable("tasks", {
  id: int("id").autoincrement().primaryKey(),
  leadId: int("leadId"),
  adCampaignId: int("adCampaignId"),
  assignedTo: int("assignedTo"),
  title: varchar("title", { length: 512 }).notNull(),
  notes: text("notes"),
  type: mysqlEnum("type", ["call", "email", "follow_up", "other"]).default("call").notNull(),
  dueAt: timestamp("dueAt"),
  status: mysqlEnum("status", ["open", "completed", "cancelled"]).default("open").notNull(),
  completedAt: timestamp("completedAt"),
  completedBy: int("completedBy"),
  createdBy: int("createdBy"),
  source: varchar("source", { length: 64 }).default("manual"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Task = typeof tasks.$inferSelect;
export type InsertTask = typeof tasks.$inferInsert;

// ─── Ad Campaigns (Facebook / Instagram) ─────────────────────────────────────
// Paid-ad campaigns, distinct from the email campaigns in email_campaigns.
// The control-center record. Ties budget + creative + landing page + automation
// together, and mirrors the objects Meta creates on its side.
export const adCampaigns = mysqlTable("ad_campaigns", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 256 }).notNull(),
  description: text("description"),
  platform: mysqlEnum("platform", ["meta", "google", "other"]).default("meta").notNull(),
  objective: mysqlEnum("objective", [
    "OUTCOME_LEADS",
    "OUTCOME_TRAFFIC",
    "OUTCOME_AWARENESS",
    "OUTCOME_ENGAGEMENT",
    "OUTCOME_SALES",
  ]).default("OUTCOME_LEADS").notNull(),
  status: mysqlEnum("status", [
    "draft",
    "scheduled",
    "active",
    "paused",
    "completed",
    "archived",
  ]).default("draft").notNull(),
  // Wiring
  landingPageId: int("landingPageId"),
  sequenceId: int("sequenceId"),
  // Budget (USD). Meta wants minor units; we store dollars and convert on push.
  dailyBudget: decimal("dailyBudget", { precision: 12, scale: 2 }),
  lifetimeBudget: decimal("lifetimeBudget", { precision: 12, scale: 2 }),
  bidStrategy: varchar("bidStrategy", { length: 64 }).default("LOWEST_COST_WITHOUT_CAP"),
  startDate: timestamp("startDate"),
  endDate: timestamp("endDate"),
  // Targeting + creative, kept as JSON so the shape can evolve with Meta's API
  targeting: json("targeting"),
  creative: json("creative"),
  // UTM tags stamped onto the landing page URL
  utmSource: varchar("utmSource", { length: 128 }).default("facebook"),
  utmMedium: varchar("utmMedium", { length: 128 }).default("paid_social"),
  utmCampaign: varchar("utmCampaign", { length: 128 }),
  utmContent: varchar("utmContent", { length: 128 }),
  // Meta mirror IDs
  metaCampaignId: varchar("metaCampaignId", { length: 64 }),
  metaAdSetId: varchar("metaAdSetId", { length: 64 }),
  metaAdId: varchar("metaAdId", { length: 64 }),
  metaCreativeId: varchar("metaCreativeId", { length: 64 }),
  metaAdAccountId: varchar("metaAdAccountId", { length: 64 }),
  syncStatus: mysqlEnum("syncStatus", ["local", "syncing", "synced", "error"]).default("local").notNull(),
  syncError: text("syncError"),
  lastSyncedAt: timestamp("lastSyncedAt"),
  // AI drafting provenance
  aiGenerated: boolean("aiGenerated").default(false).notNull(),
  aiPrompt: text("aiPrompt"),
  createdBy: int("createdBy"),
  /** API key that created the campaign, when an outside app did. */
  createdByApiKeyId: int("createdByApiKeyId"),
  /** An API key asked to start delivery; waits for an admin to approve. */
  startRequestedAt: timestamp("startRequestedAt"),
  startRequestedByKeyId: int("startRequestedByKeyId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type AdCampaign = typeof adCampaigns.$inferSelect;
export type InsertAdCampaign = typeof adCampaigns.$inferInsert;

// ─── Ad Campaign Metrics (daily insights pulled from Meta) ───────────────────
export const adCampaignMetrics = mysqlTable("ad_campaign_metrics", {
  id: int("id").autoincrement().primaryKey(),
  adCampaignId: int("adCampaignId").notNull(),
  // YYYY-MM-DD, one row per campaign per day
  date: varchar("date", { length: 10 }).notNull(),
  impressions: int("impressions").default(0).notNull(),
  reach: int("reach").default(0).notNull(),
  clicks: int("clicks").default(0).notNull(),
  spend: decimal("spend", { precision: 12, scale: 2 }).default("0.00").notNull(),
  // Leads as Meta counts them (pixel/CAPI reported)
  reportedLeads: int("reportedLeads").default(0).notNull(),
  cpc: decimal("cpc", { precision: 12, scale: 4 }),
  cpm: decimal("cpm", { precision: 12, scale: 4 }),
  ctr: decimal("ctr", { precision: 8, scale: 4 }),
  raw: json("raw"),
  fetchedAt: timestamp("fetchedAt").defaultNow().notNull(),
});

export type AdCampaignMetric = typeof adCampaignMetrics.$inferSelect;
export type InsertAdCampaignMetric = typeof adCampaignMetrics.$inferInsert;

// ─── Meta Conversions API event log ──────────────────────────────────────────
// Every server-side event we send, with the eventId used to de-duplicate against
// the browser pixel. Gives a paper trail when Events Manager disagrees with us.
export const metaConversionEvents = mysqlTable("meta_conversion_events", {
  id: int("id").autoincrement().primaryKey(),
  leadId: int("leadId"),
  adCampaignId: int("adCampaignId"),
  landingPageId: int("landingPageId"),
  eventName: varchar("eventName", { length: 64 }).notNull(),
  eventId: varchar("eventId", { length: 128 }).notNull(),
  eventTime: timestamp("eventTime").defaultNow().notNull(),
  pixelId: varchar("pixelId", { length: 64 }),
  actionSource: varchar("actionSource", { length: 32 }).default("website"),
  value: decimal("value", { precision: 12, scale: 2 }),
  currency: varchar("currency", { length: 8 }).default("USD"),
  status: mysqlEnum("status", ["pending", "sent", "failed", "skipped"]).default("pending").notNull(),
  responseCode: int("responseCode"),
  responseBody: text("responseBody"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type MetaConversionEvent = typeof metaConversionEvents.$inferSelect;
export type InsertMetaConversionEvent = typeof metaConversionEvents.$inferInsert;

// ─── Payroll: Companies (one per LLC / employer EIN) ─────────────────────────
export const payrollCompanies = mysqlTable("payroll_companies", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 256 }).notNull(),
  ein: varchar("ein", { length: 16 }),
  // How the IRS taxes the LLC — owners can only be on payroll when it is taxed as a corporation
  taxClassification: mysqlEnum("taxClassification", ["s_corp", "c_corp", "partnership", "disregarded"]).default("s_corp").notNull(),
  address: varchar("address", { length: 256 }),
  city: varchar("city", { length: 128 }),
  state: varchar("state", { length: 2 }).default("UT"),
  zip: varchar("zip", { length: 10 }),
  utahWithholdingAccount: varchar("utahWithholdingAccount", { length: 32 }),
  utahUiAccount: varchar("utahUiAccount", { length: 32 }),
  // Percent, e.g. 1.200 for 1.2% — DWS mails each employer its rate every December
  utahUiRate: decimal("utahUiRate", { precision: 6, scale: 3 }).default("1.200").notNull(),
  depositSchedule: mysqlEnum("depositSchedule", ["monthly", "semiweekly"]).default("monthly").notNull(),
  utahFilingFrequency: mysqlEnum("utahFilingFrequency", ["monthly", "quarterly", "annual"]).default("quarterly").notNull(),
  payFrequency: mysqlEnum("payFrequency", ["weekly", "biweekly", "semimonthly", "monthly", "quarterly", "annual"]).default("monthly").notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  notes: text("notes"),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type PayrollCompany = typeof payrollCompanies.$inferSelect;
export type InsertPayrollCompany = typeof payrollCompanies.$inferInsert;

// ─── Payroll: People paid by a company (owner, spouse) ───────────────────────
export const payrollPeople = mysqlTable("payroll_people", {
  id: int("id").autoincrement().primaryKey(),
  companyId: int("companyId").notNull(),
  firstName: varchar("firstName", { length: 128 }).notNull(),
  lastName: varchar("lastName", { length: 128 }).notNull(),
  // Only the last four digits are stored; full SSNs are typed straight into the filing sites
  ssnLast4: varchar("ssnLast4", { length: 4 }),
  relationship: mysqlEnum("relationship", ["owner", "spouse", "other"]).default("owner").notNull(),
  // Form W-4
  filingStatus: mysqlEnum("filingStatus", ["single", "married_joint", "head_of_household"]).default("married_joint").notNull(),
  multipleJobs: boolean("multipleJobs").default(false).notNull(),
  dependentsCredit: decimal("dependentsCredit", { precision: 10, scale: 2 }).default("0").notNull(),
  otherIncome: decimal("otherIncome", { precision: 12, scale: 2 }).default("0").notNull(),
  deductions: decimal("deductions", { precision: 12, scale: 2 }).default("0").notNull(),
  extraWithholding: decimal("extraWithholding", { precision: 10, scale: 2 }).default("0").notNull(),
  futaExempt: boolean("futaExempt").default(false).notNull(),
  utahUiExempt: boolean("utahUiExempt").default(false).notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type PayrollPerson = typeof payrollPeople.$inferSelect;
export type InsertPayrollPerson = typeof payrollPeople.$inferInsert;

// ─── Payroll: Paychecks (amounts in cents, taxes frozen when saved) ──────────
export const payrollPaychecks = mysqlTable("payroll_paychecks", {
  id: int("id").autoincrement().primaryKey(),
  companyId: int("companyId").notNull(),
  personId: int("personId").notNull(),
  payDate: date("payDate", { mode: "string" }).notNull(),
  periodStart: date("periodStart", { mode: "string" }),
  periodEnd: date("periodEnd", { mode: "string" }),
  grossCents: int("grossCents").notNull(),
  retirement401kCents: int("retirement401kCents").default(0).notNull(),
  shareholderHealthCents: int("shareholderHealthCents").default(0).notNull(),
  federalWagesCents: int("federalWagesCents").notNull(),
  stateWagesCents: int("stateWagesCents").notNull(),
  ssWagesCents: int("ssWagesCents").notNull(),
  medicareWagesCents: int("medicareWagesCents").notNull(),
  addlMedicareWagesCents: int("addlMedicareWagesCents").default(0).notNull(),
  futaWagesCents: int("futaWagesCents").notNull(),
  utahUiWagesCents: int("utahUiWagesCents").notNull(),
  federalWithholdingCents: int("federalWithholdingCents").notNull(),
  utahWithholdingCents: int("utahWithholdingCents").notNull(),
  // True when the withholding was typed in rather than taken from the formula
  withholdingOverridden: boolean("withholdingOverridden").default(false).notNull(),
  ssEmployeeCents: int("ssEmployeeCents").notNull(),
  medicareEmployeeCents: int("medicareEmployeeCents").notNull(),
  addlMedicareCents: int("addlMedicareCents").default(0).notNull(),
  ssEmployerCents: int("ssEmployerCents").notNull(),
  medicareEmployerCents: int("medicareEmployerCents").notNull(),
  futaCents: int("futaCents").notNull(),
  utahUiCents: int("utahUiCents").notNull(),
  netPayCents: int("netPayCents").notNull(),
  memo: text("memo"),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type PayrollPaycheck = typeof payrollPaychecks.$inferSelect;
export type InsertPayrollPaycheck = typeof payrollPaychecks.$inferInsert;

// ─── Payroll: Tax deposits made (EFTPS, Utah TAP, DWS) ───────────────────────
export const payrollDeposits = mysqlTable("payroll_deposits", {
  id: int("id").autoincrement().primaryKey(),
  companyId: int("companyId").notNull(),
  agency: mysqlEnum("agency", ["irs_941", "irs_940", "utah_withholding", "utah_ui"]).notNull(),
  taxYear: int("taxYear").notNull(),
  quarter: int("quarter"), // null for annual (940)
  amountCents: int("amountCents").notNull(),
  depositDate: date("depositDate", { mode: "string" }).notNull(),
  confirmation: varchar("confirmation", { length: 128 }),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type PayrollDeposit = typeof payrollDeposits.$inferSelect;
export type InsertPayrollDeposit = typeof payrollDeposits.$inferInsert;

// ─── Websites ────────────────────────────────────────────────────────────────
/**
 * Domains landing pages are served on. Ads link to the page's site, and only
 * these origins may load landing pages and post leads to the CRM. Each domain
 * forwards /lp/ (and /schedule/ for tours) to the CRM.
 */
export const websites = mysqlTable("websites", {
  id: int("id").autoincrement().primaryKey(),
  siteKey: varchar("siteKey", { length: 64 }).notNull().unique(),
  name: varchar("name", { length: 128 }).notNull(),
  baseUrl: varchar("baseUrl", { length: 255 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Website = typeof websites.$inferSelect;

// ─── API keys ────────────────────────────────────────────────────────────────
/**
 * Keys that let outside apps call the CRM's REST API (/api/v1). Only a SHA-256
 * hash is stored; the key itself is shown once, when it is created.
 */
export const apiKeys = mysqlTable("api_keys", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  /** First characters of the key, shown in the list so keys can be told apart. */
  keyPrefix: varchar("keyPrefix", { length: 16 }).notNull(),
  keyHash: varchar("keyHash", { length: 64 }).notNull().unique(),
  /** Comma-separated, e.g. "leads:write,leads:read". */
  scopes: varchar("scopes", { length: 255 }).notNull(),
  createdBy: int("createdBy"),
  /** Highest daily budget (USD) this key may give one campaign; null = no limit. */
  maxDailyBudget: decimal("maxDailyBudget", { precision: 10, scale: 2 }),
  /** Highest combined daily budget of this key's running campaigns; null = no limit. */
  maxTotalDailyBudget: decimal("maxTotalDailyBudget", { precision: 10, scale: 2 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  lastUsedAt: timestamp("lastUsedAt"),
  revokedAt: timestamp("revokedAt"),
});

export type ApiKey = typeof apiKeys.$inferSelect;

/** What each API key did: one row per write through /api/v1. */
export const apiKeyEvents = mysqlTable("api_key_events", {
  id: int("id").autoincrement().primaryKey(),
  apiKeyId: int("apiKeyId").notNull(),
  keyName: varchar("keyName", { length: 128 }).notNull(),
  action: varchar("action", { length: 64 }).notNull(),
  targetType: varchar("targetType", { length: 32 }),
  targetId: int("targetId"),
  detail: text("detail"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ApiKeyEvent = typeof apiKeyEvents.$inferSelect;

// ─── Property pages ───────────────────────────────────────────────────────────
/** A real estate lead's private page of homes. The token in its link is the only way in. */
export const propertyPages = mysqlTable("property_pages", {
  id: int("id").autoincrement().primaryKey(),
  /** Null for a base page: a master list of homes with a name and its own address, copied to clients' pages. */
  leadId: int("leadId").unique(),
  title: varchar("title", { length: 128 }),
  slug: varchar("slug", { length: 128 }).unique(),
  token: varchar("token", { length: 64 }).notNull().unique(),
  isActive: boolean("isActive").default(true).notNull(),
  /** The welcome at the top of the page; null shows the standard wording. */
  welcomeMessage: text("welcomeMessage"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const propertyHomes = mysqlTable("property_homes", {
  id: int("id").autoincrement().primaryKey(),
  pageId: int("pageId").notNull(),
  sortOrder: int("sortOrder").default(0).notNull(),
  isHidden: boolean("isHidden").default(false).notNull(),
  kind: mysqlEnum("kind", ["home", "land"]).default("home").notNull(),
  status: mysqlEnum("status", ["active", "under_contract", "sold", "off_market"]).default("active").notNull(),
  mlsNumber: varchar("mlsNumber", { length: 16 }),
  address: varchar("address", { length: 255 }).notNull(),
  price: int("price"),
  beds: int("beds"),
  baths: double("baths"),
  sqft: int("sqft"),
  acres: double("acres"),
  details: text("details"),
  /** Shown as "Listing courtesy of …" */
  listingBroker: varchar("listingBroker", { length: 128 }),
  /** Used instead of the Equity link built from the MLS number. */
  listingUrl: varchar("listingUrl", { length: 1024 }),
  photoUrl: varchar("photoUrl", { length: 512 }),
  /** Off when Street View shows the wrong place, which is common for land. */
  useStreetView: boolean("useStreetView").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type PropertyHome = typeof propertyHomes.$inferSelect;

/** Logos of the brokerages whose listings appear on property pages, matched to homes by name. */
export const brokerages = mysqlTable("brokerages", {
  nameKey: varchar("nameKey", { length: 128 }).primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  logoUrl: varchar("logoUrl", { length: 512 }).notNull(),
});

export const propertyComments = mysqlTable("property_comments", {
  id: int("id").autoincrement().primaryKey(),
  pageId: int("pageId").notNull(),
  homeId: int("homeId").notNull(),
  author: mysqlEnum("author", ["client", "staff"]).notNull(),
  authorName: varchar("authorName", { length: 128 }).notNull(),
  body: text("body").notNull(),
  /** Set explicitly: the flood limit compares it to the app's clock, and the database default follows the server's time zone. */
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** One row (id 1). The key is visible in client browsers, so it must be restricted in Google Cloud. */
export const mapsSettings = mysqlTable("maps_settings", {
  id: int("id").primaryKey(),
  streetViewKey: varchar("streetViewKey", { length: 128 }).notNull(),
});

/** One row (id 1). The access token is encrypted and never sent to the browser. */
export const content360Settings = mysqlTable("content360_settings", {
  id: int("id").primaryKey(),
  workspaceId: varchar("workspaceId", { length: 64 }).notNull(),
  accessToken: text("accessToken").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/** Posts a campaign has sent to Content 360. */
export const content360Posts = mysqlTable("content360_posts", {
  id: int("id").autoincrement().primaryKey(),
  adCampaignId: int("adCampaignId").notNull(),
  format: varchar("format", { length: 16 }).notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  postUuid: varchar("postUuid", { length: 64 }),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type InsertContent360Post = typeof content360Posts.$inferInsert;

/** Homes a lead hearted on a results page. Un-hearting sets removedAt, so hearting again doesn't alert twice. */
export const leadFavorites = mysqlTable("lead_favorites", {
  id: int("id").autoincrement().primaryKey(),
  leadId: int("leadId").notNull(),
  mls: varchar("mls", { length: 16 }).notNull(),
  address: varchar("address", { length: 255 }).notNull(),
  price: int("price"),
  broker: varchar("broker", { length: 128 }),
  favoritedAt: timestamp("favoritedAt").defaultNow().notNull(),
  removedAt: timestamp("removedAt"),
}, (t) => [uniqueIndex("uq_lead_favorites_home").on(t.leadId, t.mls)]);

export type LeadFavorite = typeof leadFavorites.$inferSelect;

/** A lead's private link to their results page, and the favorites email waiting to go out. */
export const leadFavoriteLinks = mysqlTable("lead_favorite_links", {
  leadId: int("leadId").primaryKey(),
  /** Goes in the link beside the lead id, which alone is easy to guess. */
  code: varchar("code", { length: 32 }).notNull(),
  resultsUrl: varchar("resultsUrl", { length: 512 }),
  /** When they first hearted a home since the last favorites email; null when there is nothing new to send. */
  changedAt: timestamp("changedAt"),
  emailDueAt: timestamp("emailDueAt"),
  emailedAt: timestamp("emailedAt"),
  /** Set when they use the opt-out link in a favorites email. */
  emailsOffAt: timestamp("emailsOffAt"),
});
