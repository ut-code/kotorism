ALTER TABLE "notebooks" ADD COLUMN "isCommunityShared" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "notebooks" ADD COLUMN "allowCommunityEdits" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "notebooks_isCommunityShared_createdAt_idx"
ON "notebooks"("isCommunityShared", "createdAt");
