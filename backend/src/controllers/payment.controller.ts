import type { Request, Response } from "express";
import { env } from "../config/env.js";
import { AppError, BadRequestError } from "../lib/errors.js";
import { verifyPaymentSignature } from "../utils/payment-signature.js";

export function receivePaymentWebhook(req: Request, _res: Response): void {
  if (!Buffer.isBuffer(req.body)) {
    throw new BadRequestError("Webhook body must be sent as application/json");
  }

  const signature = req.get("X-Payment-Signature");

  if (!verifyPaymentSignature(req.body, signature, env.PAYMENT_WEBHOOK_SECRET)) {
    throw new BadRequestError("Invalid payment webhook signature");
  }

  throw new AppError(
    "Payment webhook processing is not implemented",
    501,
    "WEBHOOK_NOT_IMPLEMENTED",
  );
}