import { z } from "zod";

const APPROVED_TEST_CARDS = ["4242424242424242", "5555555555554444"];
const DECLINED_TEST_CARD = "4000000000000002";
const testCards = [...APPROVED_TEST_CARDS, DECLINED_TEST_CARD];

function isNotExpired(expiry: string): boolean {
  const [month, year] = expiry.split("/").map(Number);
  // Day 1 of the following month: a card is valid through the end of its expiry month.
  return Date.UTC(2000 + year!, month!, 1) > Date.now();
}

// Only published test numbers are accepted, so a real card can never be used here.
export const cardPaymentSchema = z
  .strictObject({
    cardNumber: z
      .string()
      .max(32)
      .transform((value) => value.replace(/[\s-]/g, ""))
      .refine((value) => testCards.includes(value), { message: "Only test cards are accepted" }),
    cardHolder: z.string().trim().min(2).max(80),
    expiry: z
      .string()
      .regex(/^(0[1-9]|1[0-2])\/\d{2}$/, { message: "Expiry must be in MM/YY format", abort: true })
      .refine(isNotExpired, { message: "Card has expired" }),
    cvc: z.string().regex(/^\d{3}$/, "CVC must be 3 digits"),
  })
  .transform(({ cardNumber }) => ({ approved: cardNumber !== DECLINED_TEST_CARD }));

export type CardPaymentInput = z.output<typeof cardPaymentSchema>;
