CREATE TABLE "users" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "expiresAt" DATETIME NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL,
    CONSTRAINT "session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
--> statement-breakpoint
CREATE TABLE "accounts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" DATETIME,
    "refreshTokenExpiresAt" DATETIME,
    "scope" TEXT,
    "password" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
--> statement-breakpoint
CREATE TABLE "verifications" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notebooks" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "columns" JSONB NOT NULL,
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL, "favorite" BOOLEAN NOT NULL DEFAULT false, "listPosition" INTEGER NOT NULL DEFAULT 0, "studied" BOOLEAN NOT NULL DEFAULT false, "language" TEXT, "isCommunityShared" BOOLEAN NOT NULL DEFAULT false, "allowCommunityEdits" BOOLEAN NOT NULL DEFAULT false, "communitySharedAt" DATETIME,
    CONSTRAINT "Notebook_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
--> statement-breakpoint
CREATE TABLE "section_progress" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "sectionSlug" TEXT NOT NULL,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "correctCount" INTEGER NOT NULL DEFAULT 0,
    "box" INTEGER NOT NULL DEFAULT 0,
    "autoTagged" BOOLEAN NOT NULL DEFAULT false,
    "manuallyTagged" BOOLEAN NOT NULL DEFAULT false,
    "needsReview" BOOLEAN NOT NULL DEFAULT false,
    "nextReviewAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastReviewedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL, "practiceCompleted" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "SectionProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
--> statement-breakpoint
CREATE TABLE "essay_submissions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "topicSource" TEXT NOT NULL,
    "topicId" TEXT,
    "topicPrompt" TEXT NOT NULL,
    "targetWordCount" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "feedback" JSONB NOT NULL,
    "model" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EssaySubmission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
--> statement-breakpoint
CREATE TABLE "translation_submissions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "problemSource" TEXT NOT NULL DEFAULT 'preset',
    "direction" TEXT NOT NULL,
    "problemId" TEXT,
    "sourceText" TEXT NOT NULL,
    "referenceTranslation" TEXT,
    "content" TEXT NOT NULL,
    "feedback" JSONB NOT NULL,
    "model" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TranslationSubmission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
--> statement-breakpoint
CREATE TABLE "card_progress" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cardId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "starred" BOOLEAN NOT NULL DEFAULT false,
    "starCount" INTEGER NOT NULL DEFAULT 0,
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CardProgress_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "cards" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CardProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
--> statement-breakpoint
CREATE TABLE "cards" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "notebookId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Card_notebookId_fkey" FOREIGN KEY ("notebookId") REFERENCES "notebooks" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
--> statement-breakpoint
CREATE TABLE "notebook_invites" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "token" TEXT NOT NULL,
    "notebookId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NotebookInvite_notebookId_fkey" FOREIGN KEY ("notebookId") REFERENCES "notebooks" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
--> statement-breakpoint
CREATE TABLE "notebook_shares" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "notebookId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NotebookShare_notebookId_fkey" FOREIGN KEY ("notebookId") REFERENCES "notebooks" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NotebookShare_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
--> statement-breakpoint
CREATE INDEX "notebooks_userId_idx" ON "notebooks"("userId");
--> statement-breakpoint
CREATE INDEX "notebook_shares_userId_idx" ON "notebook_shares"("userId");
--> statement-breakpoint
CREATE UNIQUE INDEX "notebook_shares_notebookId_userId_key" ON "notebook_shares"("notebookId", "userId");
--> statement-breakpoint
CREATE UNIQUE INDEX "notebook_invites_token_key" ON "notebook_invites"("token");
--> statement-breakpoint
CREATE INDEX "notebook_invites_notebookId_idx" ON "notebook_invites"("notebookId");
--> statement-breakpoint
CREATE INDEX "cards_notebookId_position_idx" ON "cards"("notebookId", "position");
--> statement-breakpoint
CREATE INDEX "card_progress_userId_starred_idx" ON "card_progress"("userId", "starred");
--> statement-breakpoint
CREATE UNIQUE INDEX "card_progress_cardId_userId_key" ON "card_progress"("cardId", "userId");
--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
--> statement-breakpoint
CREATE INDEX "section_progress_userId_language_needsReview_idx" ON "section_progress"("userId", "language", "needsReview");
--> statement-breakpoint
CREATE UNIQUE INDEX "section_progress_userId_language_sectionSlug_key" ON "section_progress"("userId", "language", "sectionSlug");
--> statement-breakpoint
CREATE INDEX "essay_submissions_userId_language_createdAt_idx" ON "essay_submissions"("userId", "language", "createdAt");
--> statement-breakpoint
CREATE INDEX "translation_submissions_userId_language_createdAt_idx" ON "translation_submissions"("userId", "language", "createdAt");
--> statement-breakpoint
CREATE INDEX "sessions_userId_idx" ON "sessions"("userId");
--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_token_key" ON "sessions"("token");
--> statement-breakpoint
CREATE INDEX "accounts_userId_idx" ON "accounts"("userId");
--> statement-breakpoint
CREATE INDEX "verifications_identifier_idx" ON "verifications"("identifier");
--> statement-breakpoint
CREATE TABLE "notebook_views" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "notebookId" TEXT NOT NULL,
    "lastViewedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notebook_views_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "notebook_views_notebookId_fkey" FOREIGN KEY ("notebookId") REFERENCES "notebooks" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
--> statement-breakpoint
CREATE TABLE "section_views" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "sectionSlug" TEXT NOT NULL,
    "lastViewedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "section_views_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
--> statement-breakpoint
CREATE INDEX "notebook_views_userId_lastViewedAt_idx" ON "notebook_views"("userId", "lastViewedAt");
--> statement-breakpoint
CREATE UNIQUE INDEX "notebook_views_userId_notebookId_key" ON "notebook_views"("userId", "notebookId");
--> statement-breakpoint
CREATE INDEX "section_views_userId_lastViewedAt_idx" ON "section_views"("userId", "lastViewedAt");
--> statement-breakpoint
CREATE UNIQUE INDEX "section_views_userId_language_sectionSlug_key" ON "section_views"("userId", "language", "sectionSlug");
--> statement-breakpoint
CREATE TABLE "study_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "occurredAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eventType" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "deckId" TEXT,
    "language" TEXT,
    CONSTRAINT "study_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
--> statement-breakpoint
CREATE INDEX "study_events_userId_occurredAt_idx" ON "study_events"("userId", "occurredAt");
--> statement-breakpoint
CREATE TABLE "study_time_logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "deckId" TEXT,
    "language" TEXT,
    "seconds" INTEGER NOT NULL DEFAULT 0,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "study_time_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
--> statement-breakpoint
CREATE TABLE "study_streaks" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "currentStreak" INTEGER NOT NULL DEFAULT 0,
    "longestStreak" INTEGER NOT NULL DEFAULT 0,
    "lastStudyDay" TEXT NOT NULL,
    "celebratedStreak" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "study_streaks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
--> statement-breakpoint
CREATE TABLE "study_daily_stats" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "deckId" TEXT NOT NULL DEFAULT '',
    "language" TEXT NOT NULL DEFAULT '',
    "count" INTEGER NOT NULL DEFAULT 0,
    "seconds" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "study_daily_stats_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
--> statement-breakpoint
CREATE INDEX "study_daily_stats_userId_day_idx" ON "study_daily_stats"("userId", "day");
--> statement-breakpoint
CREATE UNIQUE INDEX "study_daily_stats_userId_day_eventType_deckId_language_key" ON "study_daily_stats"("userId", "day", "eventType", "deckId", "language");
--> statement-breakpoint
CREATE INDEX "study_time_logs_userId_day_idx" ON "study_time_logs"("userId", "day");
--> statement-breakpoint
CREATE UNIQUE INDEX "study_time_logs_userId_clientId_day_key" ON "study_time_logs"("userId", "clientId", "day");
--> statement-breakpoint
CREATE UNIQUE INDEX "study_streaks_userId_key" ON "study_streaks"("userId");
--> statement-breakpoint
CREATE TABLE "deleted_notebooks" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "deletedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_providerId_accountId_key" ON "accounts"("providerId", "accountId");
--> statement-breakpoint
CREATE TABLE "community_notebook_favorites" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "notebookId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "community_notebook_favorites_notebookId_fkey"
      FOREIGN KEY ("notebookId") REFERENCES "notebooks" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "community_notebook_favorites_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX "community_notebook_favorites_notebookId_userId_key"
ON "community_notebook_favorites"("notebookId", "userId");
--> statement-breakpoint
CREATE INDEX "community_notebook_favorites_userId_createdAt_idx"
ON "community_notebook_favorites"("userId", "createdAt");
--> statement-breakpoint
CREATE INDEX "notebooks_isCommunityShared_communitySharedAt_idx"
ON "notebooks"("isCommunityShared", "communitySharedAt");
