CREATE TABLE "BookingConfirmationEmail" (
    "bookingId" INTEGER NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimToken" TEXT,
    "sentAt" TIMESTAMP(3),
    "discardedAt" TIMESTAMP(3),
    CONSTRAINT "BookingConfirmationEmail_pkey" PRIMARY KEY ("bookingId"),
    CONSTRAINT "BookingConfirmationEmail_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "BookingConfirmationEmail_sentAt_discardedAt_nextAttemptAt_idx"
ON "BookingConfirmationEmail"("sentAt", "discardedAt", "nextAttemptAt");
