ALTER TABLE "section_progress" ADD COLUMN "practiceCompleted" BOOLEAN NOT NULL DEFAULT false;

UPDATE "section_progress"
SET "practiceCompleted" = true
WHERE "attemptCount" > 0;
