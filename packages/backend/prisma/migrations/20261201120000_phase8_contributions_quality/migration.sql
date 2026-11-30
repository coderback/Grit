-- AlterTable
ALTER TABLE "foods" ADD COLUMN     "addedById" TEXT,
ADD COLUMN     "sourceQuality" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'active';

-- CreateTable
CREATE TABLE "food_submissions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "barcode" TEXT NOT NULL,
    "foodId" TEXT,
    "name" TEXT NOT NULL,
    "brand" TEXT,
    "nutrients" JSONB NOT NULL,
    "servingLabel" TEXT,
    "servingGrams" DOUBLE PRECISION,
    "ingredients" TEXT,
    "problems" TEXT[],
    "outcome" TEXT NOT NULL,
    "shareOff" BOOLEAN NOT NULL DEFAULT false,
    "sharedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "food_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_reports" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "foodId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "food_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_duplicates" (
    "id" TEXT NOT NULL,
    "foodId" TEXT NOT NULL,
    "otherId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "food_duplicates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "food_submissions_barcode_idx" ON "food_submissions"("barcode");

-- CreateIndex
CREATE INDEX "food_submissions_foodId_idx" ON "food_submissions"("foodId");

-- CreateIndex
CREATE INDEX "food_submissions_userId_createdAt_idx" ON "food_submissions"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "food_reports_foodId_idx" ON "food_reports"("foodId");

-- CreateIndex
CREATE UNIQUE INDEX "food_reports_userId_foodId_key" ON "food_reports"("userId", "foodId");

-- CreateIndex
CREATE INDEX "food_duplicates_otherId_idx" ON "food_duplicates"("otherId");

-- CreateIndex
CREATE UNIQUE INDEX "food_duplicates_foodId_otherId_key" ON "food_duplicates"("foodId", "otherId");

-- AddForeignKey
ALTER TABLE "foods" ADD CONSTRAINT "foods_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_submissions" ADD CONSTRAINT "food_submissions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_submissions" ADD CONSTRAINT "food_submissions_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "foods"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_reports" ADD CONSTRAINT "food_reports_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_reports" ADD CONSTRAINT "food_reports_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_duplicates" ADD CONSTRAINT "food_duplicates_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_duplicates" ADD CONSTRAINT "food_duplicates_otherId_fkey" FOREIGN KEY ("otherId") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Until now quality was the source's own figure: keep it as that
UPDATE "foods" SET "sourceQuality" = "quality";

-- Only the backend reads and writes these, like every other table
ALTER TABLE "food_submissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "food_reports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "food_duplicates" ENABLE ROW LEVEL SECURITY;
