import { z } from "zod";

export const paymentWebhookSchema = z.strictObject({
  eventId: z.string().max(128).refine((value) => value.trim().length > 0, {
    message: "Event ID must not be blank",
  }),
  paymentId: z.number().int().positive().max(2_147_483_647),
  status: z.enum(["PAID", "FAILED"]),
});

export type PaymentWebhookInput = z.infer<typeof paymentWebhookSchema>;
