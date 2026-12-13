UPDATE "notebooks"
SET "favorite" = true
WHERE EXISTS (
  SELECT 1
  FROM "community_notebook_favorites"
  WHERE "community_notebook_favorites"."notebookId" = "notebooks"."id"
    AND "community_notebook_favorites"."userId" = "notebooks"."userId"
);
