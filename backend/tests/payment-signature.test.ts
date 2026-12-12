import { createHmac } from "node:crypto";
import { expect, it } from "vitest";
import { verifyPaymentSignature } from "../src/utils/payment-signature.js";

const secret = "example-test-key";
const body = Buffer.from('{"status":"PAID"}');
const signature = createHmac("sha256", secret).update(body).digest("hex");

it("accepts a valid payment signature", () => {
  expect(verifyPaymentSignature(body, signature, secret)).toBe(true);
});

it("rejects a signature when the body bytes change", () => {
  const changedBody = Buffer.from('{"status": "PAID"}');

  expect(verifyPaymentSignature(changedBody, signature, secret)).toBe(false);
});

it("rejects a signature generated with a different secret", () => {
  expect(verifyPaymentSignature(body, signature, "another-test-key")).toBe(false);
});

it.each([undefined, "", "short", "g".repeat(64)])(
  "rejects a missing or malformed signature (%s)",
  (invalidSignature) => {
    expect(verifyPaymentSignature(body, invalidSignature, secret)).toBe(false);
  },
);
