-- Add soft-delete visibility flag on brands
ALTER TABLE "Brand"
ADD COLUMN "isVisible" BOOLEAN NOT NULL DEFAULT true;

-- Relax domain uniqueness so users can have multiple brands with same domain
DROP INDEX IF EXISTS "Brand_userId_domain_key";

-- Add index to speed up visible-brand list queries
CREATE INDEX "Brand_userId_isVisible_createdAt_idx"
ON "Brand"("userId", "isVisible", "createdAt");
