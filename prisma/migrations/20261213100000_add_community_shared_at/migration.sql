ALTER TABLE "notebooks" ADD COLUMN "communitySharedAt" DATETIME;

UPDATE "notebooks"
SET "communitySharedAt" = "createdAt"
WHERE "isCommunityShared" = true;

DROP INDEX "notebooks_isCommunityShared_createdAt_idx";

CREATE INDEX "notebooks_isCommunityShared_communitySharedAt_idx"
ON "notebooks"("isCommunityShared", "communitySharedAt");
