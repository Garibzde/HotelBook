CREATE INDEX "Booking_status_expiresAt_idx" ON "Booking"("status", "expiresAt");

CREATE TABLE "PaymentWebhookEvent" (
    "eventId" VARCHAR(128) NOT NULL,
    "paymentId" INTEGER NOT NULL,
    "status" "PaymentStatus" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentWebhookEvent_pkey" PRIMARY KEY ("eventId"),
    CONSTRAINT "PaymentWebhookEvent_result_check" CHECK ("status" IN ('PAID', 'FAILED')),
    CONSTRAINT "PaymentWebhookEvent_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "PaymentWebhookEvent_paymentId_idx" ON "PaymentWebhookEvent"("paymentId");
