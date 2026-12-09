import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { auth, createHotel, createUser } from "./helpers/factories.js";

describe("POST /api/auth/register", () => {
  it("always creates a USER and ignores role and managedHotelId (rule 5)", async () => {
    const hotel = await createHotel();

    const res = await request(app).post("/api/auth/register").send({
      name: "Test Person",
      email: "person@test.local",
      password: "Password123",
      role: "ADMIN",
      managedHotelId: hotel.id,
    });

    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe("USER");
    expect(res.body.data.user).not.toHaveProperty("passwordHash");
    expect(typeof res.body.data.token).toBe("string");

    const saved = await prisma.user.findUniqueOrThrow({ where: { email: "person@test.local" } });
    expect(saved.role).toBe("USER");
    expect(saved.managedHotelId).toBeNull();
    expect(saved.passwordHash).not.toBe("Password123");
  });

  it("stores the e-mail in lowercase and rejects duplicates in any letter case (rule 11)", async () => {
    const body = { name: "Test Person", password: "Password123" };

    const first = await request(app)
      .post("/api/auth/register")
      .send({ ...body, email: "Person@Test.local" });
    const second = await request(app)
      .post("/api/auth/register")
      .send({ ...body, email: "PERSON@test.LOCAL" });

    expect(first.status).toBe(201);
    expect(first.body.data.user.email).toBe("person@test.local");
    expect(second.status).toBe(409);
    expect(await prisma.user.count()).toBe(1);
  });

  it.each([
    ["weak password", { name: "Test Person", email: "a@test.local", password: "abc" }],
    ["invalid e-mail", { name: "Test Person", email: "not-an-email", password: "Password123" }],
    ["short name", { name: "X", email: "b@test.local", password: "Password123" }],
  ])("rejects %s with 400", async (_label, body) => {
    const res = await request(app).post("/api/auth/register").send(body);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });
});

describe("POST /api/auth/login", () => {
  it("returns a token for correct credentials", async () => {
    await createUser("USER", { email: "login@test.local", password: "Password123" });

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "login@test.local", password: "Password123" });

    expect(res.status).toBe(200);
    expect(typeof res.body.data.token).toBe("string");
    expect(res.body.data.user).not.toHaveProperty("passwordHash");
  });

  it("gives the same 401 answer for a wrong password and an unknown e-mail", async () => {
    await createUser("USER", { email: "login@test.local", password: "Password123" });

    const wrongPassword = await request(app)
      .post("/api/auth/login")
      .send({ email: "login@test.local", password: "WrongPassword1" });
    const unknownEmail = await request(app)
      .post("/api/auth/login")
      .send({ email: "nobody@test.local", password: "Password123" });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.message).toBe(unknownEmail.body.message);
  });
});

describe("GET /api/auth/me", () => {
  it("requires a valid token", async () => {
    const { user, token } = await createUser("USER");

    const withToken = await request(app).get("/api/auth/me").set(auth(token));
    const noToken = await request(app).get("/api/auth/me");
    const garbage = await request(app).get("/api/auth/me").set(auth("not.a.token"));

    expect(withToken.status).toBe(200);
    expect(withToken.body.data.id).toBe(user.id);
    expect(noToken.status).toBe(401);
    expect(garbage.status).toBe(401);
  });

  it("rejects the token of a user that no longer exists", async () => {
    const { user, token } = await createUser("USER");
    await prisma.user.delete({ where: { id: user.id } });

    const res = await request(app).get("/api/auth/me").set(auth(token));

    expect(res.status).toBe(401);
  });
});
