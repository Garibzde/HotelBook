import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyPaymentSignature(
  rawBody: Buffer,
  signature: string | undefined,
  secret: string,
): boolean {
  if (!signature || signature.length !== 64 || !/^[0-9a-f]+$/i.test(signature)) {
    return false;
  }

  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const received = Buffer.from(signature, "hex");

  return timingSafeEqual(expected, received);
}