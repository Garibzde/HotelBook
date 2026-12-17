import { expect, it } from "vitest";
import { paymentWebhookSchema } from "../src/schemas/payment-webhook.schema.js";

const event = {
  eventId: "mock-event-1",
  paymentId: 42,
  status: "PAID",
};

it.each(["PAID", "FAILED"])("accepts a %s event", (status) => {
  const input = { ...event, status };

  expect(paymentWebhookSchema.parse(input)).toEqual(input);
});

it.each([
  ["missing event ID", { paymentId: 42, status: "PAID" }],
  ["blank event ID", { ...event, eventId: "   " }],
  ["string payment ID", { ...event, paymentId: "42" }],
  ["zero payment ID", { ...event, paymentId: 0 }],
  ["out-of-range payment ID", { ...event, paymentId: 2_147_483_648 }],
  ["unsupported status", { ...event, status: "PENDING" }],
  ["unexpected amount", { ...event, amount: 1 }],
])("rejects %s", (_description, input) => {
  expect(paymentWebhookSchema.safeParse(input).success).toBe(false);
});