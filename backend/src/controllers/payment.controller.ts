import type { Request, Response } from "express";
import { env } from "../config/env.js";
import { BadRequestError } from "../lib/errors.js";
import { paymentWebhookSchema } from "../schemas/payment-webhook.schema.js";
import { applyPaymentWebhook } from "../services/payment.service.js";
import { verifyPaymentSignature } from "../utils/payment-signature.js";
import { sendSuccess } from "../utils/response.js";
import { validate } from "../utils/validate.js";

export async function receivePaymentWebhook(req: Request, res: Response) {
  if (!Buffer.isBuffer(req.body)) {
    throw new BadRequestError("Webhook body must be sent as application/json");
  }

  const signature = req.get("X-Payment-Signature");

  if (!verifyPaymentSignature(req.body, signature, env.PAYMENT_WEBHOOK_SECRET)) {
    throw new BadRequestError("Invalid payment webhook signature");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(req.body));
  } catch {
    throw new BadRequestError("Webhook body contains invalid JSON");
  }

  const input = validate(paymentWebhookSchema, payload);
  const result = await applyPaymentWebhook(input);
  sendSuccess(res, result, result.duplicate ? "Webhook already processed" : "Webhook processed");
}
