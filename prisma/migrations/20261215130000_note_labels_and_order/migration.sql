-- ===========================================================================
-- Notes: manual order + labels.
--
-- `position` lets the board be reordered by dragging (smaller comes first),
-- and `labels` are free-form strings used to filter notes only. Both are
-- additive with defaults, so existing notes stay valid. Existing notes are
-- backfilled into the order they were already shown in (pinned first, then most
-- recently updated).
-- ===========================================================================

-- AlterTable
ALTER TABLE "Note" ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "labels" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Backfill: keep the previous visual order (pinned first, newest edit first).
WITH ranked AS (
    SELECT
        "id",
        ROW_NUMBER() OVER (
            PARTITION BY "userId"
            ORDER BY "pinned" DESC, "updatedAt" DESC, "id" ASC
        ) - 1 AS pos
    FROM "Note"
)
UPDATE "Note" AS n
SET "position" = ranked.pos
FROM ranked
WHERE n."id" = ranked."id";

-- CreateIndex
CREATE INDEX "Note_userId_pinned_position_idx" ON "Note"("userId", "pinned", "position");
