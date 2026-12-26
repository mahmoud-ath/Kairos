-- ===========================================================================
-- Goal details: a short "why" note and archive flag on Goal, plus an optional
-- link from a Habit to a Goal so recurring habits show up on long-term goals.
--
-- Additive: two nullable/defaulted Goal columns and one nullable Habit column.
-- ===========================================================================

-- AlterTable
ALTER TABLE "Goal" ADD COLUMN "description" TEXT;
ALTER TABLE "Goal" ADD COLUMN "archived" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Habit" ADD COLUMN "goalId" TEXT;

-- CreateIndex
CREATE INDEX "Habit_userId_goalId_idx" ON "Habit"("userId", "goalId");

-- AddForeignKey
ALTER TABLE "Habit" ADD CONSTRAINT "Habit_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "Goal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
