import express, { Router } from "express";
import { receivePaymentWebhook } from "../controllers/payment.controller.js";
import { apiLimiter } from "../middleware/rateLimit.js";

const router = Router();

router.post(
  "/webhook",
  apiLimiter,
  express.raw({ type: "application/json", limit: "1mb" }),
  receivePaymentWebhook,
);

export default router;