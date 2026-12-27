-- CreateTable
CREATE TABLE "coach_suggestions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "coach_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "coach_suggestions_userId_createdAt_idx" ON "coach_suggestions"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "coach_suggestions_messageId_idx" ON "coach_suggestions"("messageId");

-- AddForeignKey
ALTER TABLE "coach_suggestions" ADD CONSTRAINT "coach_suggestions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coach_suggestions" ADD CONSTRAINT "coach_suggestions_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "ai_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Supabase exposes tables over its API: no policies means only the backend can read this
ALTER TABLE "coach_suggestions" ENABLE ROW LEVEL SECURITY;
