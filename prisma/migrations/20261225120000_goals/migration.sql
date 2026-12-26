-- ===========================================================================
-- Goals: what a task is for, plus the goal's weight on the Magic Task draw.
--
-- Additive: a new table and one nullable column on Task. Existing tasks simply
-- have no goal (`NULL` = the baseline weight of 1 in Magic Task).
-- ===========================================================================

-- CreateTable
CREATE TABLE "Goal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#22c55e',
    "weight" INTEGER NOT NULL DEFAULT 1,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Goal_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "Task" ADD COLUMN "goalId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Goal_userId_name_key" ON "Goal"("userId", "name");
CREATE INDEX "Goal_userId_position_idx" ON "Goal"("userId", "position");
CREATE INDEX "Task_userId_goalId_idx" ON "Task"("userId", "goalId");

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "Goal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
