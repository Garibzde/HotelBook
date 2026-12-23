import jwt from "jsonwebtoken";
import request from "supertest";
import { beforeEach, expect, it, vi } from "vitest";
import app from "../src/app.js";
import { env } from "../src/config/env.js";
import type { EmailMessage } from "../src/lib/gmail.js";
import { signResetToken } from "../src/utils/jwt.js";
import { auth, createUser } from "./helpers/factories.js";

const send = vi.hoisted(() => vi.fn<(message: EmailMessage) => Promise<void>>());
vi.mock("../src/lib/gmail.js", () => ({ createGmailSender: () => send }));

const email = "forgetful@test.local";
const oldPassword = "Password123";
const newPassword = "NewPassword456";
const forgot = (address: string) => request(app).post("/api/auth/forgot-password").send({ email: address });
const reset = (token: string, password = newPassword) => request(app).post("/api/auth/reset-password").send({ token, password });
const login = (password: string) => request(app).post("/api/auth/login").send({ email, password });

beforeEach(() => {
  send.mockReset();
  send.mockResolvedValue(undefined);
});

async function requestLink() {
  expect((await forgot(email)).status).toBe(200);
  expect(send).toHaveBeenCalled();
  const message = send.mock.lastCall![0];
  return { message, token: /#reset=([\w.-]+)/.exec(message.text)![1]! };
}

it("emails a link that sets a new password once and ends older sessions", async () => {
  const { token: session } = await createUser("USER", { email, password: oldPassword, name: "Guest <b>" });
  const { message, token } = await requestLink();

  expect(message.to).toBe(email);
  expect(message.text).toContain(`${env.APP_URL}/#reset=`);
  expect(message.html).toContain("Guest &lt;b&gt;");
  expect((await request(app).get("/api/auth/me").set(auth(session))).status).toBe(200);

  const response = await reset(token);
  expect(response.status).toBe(200);
  expect(JSON.stringify(response.body)).not.toContain("passwordHash");

  expect((await login(oldPassword)).status).toBe(401);
  const signedIn = await login(newPassword);
  expect(signedIn.status).toBe(200);
  expect((await request(app).get("/api/auth/me").set(auth(session))).status).toBe(401);
  expect((await request(app).get("/api/auth/me").set(auth(signedIn.body.data.token))).status).toBe(200);

  expect((await reset(token, "ThirdPassword789")).status).toBe(400);
  expect((await login(newPassword)).status).toBe(200);
});

it("uses a link only once for simultaneous requests", async () => {
  await createUser("USER", { email, password: oldPassword });
  const { token } = await requestLink();
  const responses = await Promise.all([reset(token), reset(token, "OtherPassword789")]);
  expect(responses.map(({ status }) => status).sort()).toEqual([200, 400]);
});

it("gives the same answer for unknown, staff and failing addresses", async () => {
  await createUser("USER", { email, password: oldPassword });
  await createUser("ADMIN", { email: "boss@test.local", password: oldPassword });

  const known = await forgot(email.toUpperCase());
  expect(send).toHaveBeenCalledTimes(1);
  const unknown = await forgot("nobody@test.local");
  const staff = await forgot("boss@test.local");
  expect(send).toHaveBeenCalledTimes(1);
  send.mockRejectedValueOnce(new Error("SMTP error"));
  const failing = await forgot(email);

  for (const response of [known, unknown, staff, failing]) {
    expect(response.status).toBe(200);
    expect(response.body).toEqual(known.body);
  }
});

it("rejects expired, foreign and malformed tokens without changing the password", async () => {
  const { user, token: session } = await createUser("USER", { email, password: oldPassword });
  const admin = await createUser("ADMIN", { password: oldPassword });
  const { token } = await requestLink();

  expect((await reset(session)).status).toBe(400);
  expect((await reset("not.a.token")).status).toBe(400);
  expect((await reset(signResetToken(admin.user.id, admin.user.passwordHash))).status).toBe(400);
  expect((await reset(jwt.sign({}, env.JWT_SECRET, { subject: String(user.id) }))).status).toBe(400);
  expect((await request(app).get("/api/auth/me").set(auth(token))).status).toBe(401);

  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 31 * 60_000 });
  try {
    expect((await reset(token)).status).toBe(400);
  } finally {
    vi.useRealTimers();
  }
  expect((await login(oldPassword)).status).toBe(200);
});

it("validates the email and the new password", async () => {
  await createUser("USER", { email, password: oldPassword });
  const { token } = await requestLink();
  expect((await forgot("not-an-email")).status).toBe(400);
  expect((await reset(token, "short")).status).toBe(400);
  expect((await reset(token)).status).toBe(200);
});

it("reports that reset is unavailable when email is disabled", async () => {
  const enabled = env.BOOKING_EMAIL_ENABLED;
  env.BOOKING_EMAIL_ENABLED = false;
  try {
    expect((await forgot(email)).status).toBe(503);
    expect(send).not.toHaveBeenCalled();
  } finally {
    env.BOOKING_EMAIL_ENABLED = enabled;
  }
});
