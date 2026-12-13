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

CREATE UNIQUE INDEX "community_notebook_favorites_notebookId_userId_key"
ON "community_notebook_favorites"("notebookId", "userId");

CREATE INDEX "community_notebook_favorites_userId_createdAt_idx"
ON "community_notebook_favorites"("userId", "createdAt");
