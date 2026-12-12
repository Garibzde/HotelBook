import { createHmac } from "node:crypto";
import request from "supertest";
import { expect, it } from "vitest";
import app from "../src/app.js";
import { env } from "../src/config/env.js";

const endpoint = "/api/payments/webhook";
const body = '{ "status": "PAID" }';

function sign(payload: string): string {
  return createHmac("sha256", env.PAYMENT_WEBHOOK_SECRET)
    .update(payload, "utf8")
    .digest("hex");
}

it("rejects a missing webhook signature", async () => {
  const response = await request(app)
    .post(endpoint)
    .set("Content-Type", "application/json")
    .send(body);

  expect(response.status).toBe(400);
  expect(response.body.message).toBe("Invalid payment webhook signature");
});

it("rejects a signature when the request bytes change", async () => {
  const response = await request(app)
    .post(endpoint)
    .set("Content-Type", "application/json")
    .set("X-Payment-Signature", sign(body))
    .send('{"status":"PAID"}');

  expect(response.status).toBe(400);
  expect(response.body.message).toBe("Invalid payment webhook signature");
});

it("accepts the signature before reaching the processing step", async () => {
  const response = await request(app)
    .post(endpoint)
    .set("Content-Type", "application/json")
    .set("X-Payment-Signature", sign(body))
    .send(body);

  expect(response.status).toBe(501);
  expect(response.body.code).toBe("WEBHOOK_NOT_IMPLEMENTED");
});