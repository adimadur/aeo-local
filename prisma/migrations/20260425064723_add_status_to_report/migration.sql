-- AlterTable
ALTER TABLE "Report" ADD COLUMN     "failureReason" TEXT,
ADD COLUMN     "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'complete',
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "ErrorLog" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "phase" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'error',
    "userId" TEXT,
    "brandId" TEXT,
    "reportId" TEXT,
    "provider" TEXT,
    "message" TEXT NOT NULL,
    "stack" TEXT,
    "context" JSONB,

    CONSTRAINT "ErrorLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ErrorLog_createdAt_idx" ON "ErrorLog"("createdAt");

-- CreateIndex
CREATE INDEX "ErrorLog_reportId_createdAt_idx" ON "ErrorLog"("reportId", "createdAt");

-- CreateIndex
CREATE INDEX "ErrorLog_brandId_createdAt_idx" ON "ErrorLog"("brandId", "createdAt");

-- CreateIndex
CREATE INDEX "ErrorLog_phase_severity_createdAt_idx" ON "ErrorLog"("phase", "severity", "createdAt");

-- CreateIndex
CREATE INDEX "Report_brandId_status_idx" ON "Report"("brandId", "status");
