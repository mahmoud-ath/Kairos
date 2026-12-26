-- ===========================================================================
-- Settings.navMode: how the workspace sidebar is shown on wide screens.
--
-- `expanded` (the default) is the full list; `rail` is the icon-only column.
-- Additive with a default, so existing rows keep the sidebar they have today.
-- ===========================================================================

-- AlterTable
ALTER TABLE "Settings" ADD COLUMN "navMode" TEXT NOT NULL DEFAULT 'expanded';
