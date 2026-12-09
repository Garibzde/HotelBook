import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { auth, createHotel, createUser } from "./helpers/factories.js";

const managerBody = (hotelId: number) => ({
  name: "Hotel Manager",
  email: "manager@test.local",
  password: "Password123",
  hotelId,
});

describe("POST /api/admin/managers", () => {
  it("lets an admin create a manager and ignores the role in the body", async () => {
    const hotel = await createHotel();
    const admin = await createUser("ADMIN");

    const res = await request(app)
      .post("/api/admin/managers")
      .set(auth(admin.token))
      .send({ ...managerBody(hotel.id), role: "ADMIN" });

    expect(res.status).toBe(201);
    expect(res.body.data.role).toBe("MANAGER");
    expect(res.body.data.managedHotelId).toBe(hotel.id);
    expect(res.body.data).not.toHaveProperty("passwordHash");
    expect(res.body.data).not.toHaveProperty("token");

    const saved = await prisma.user.findUniqueOrThrow({ where: { email: "manager@test.local" } });
    expect(saved.role).toBe("MANAGER");
  });

  it("creates a manager who can sign in and manage only their own hotel (rule 7)", async () => {
    const hotel = await createHotel();
    const otherHotel = await createHotel();
    const admin = await createUser("ADMIN");

    await request(app).post("/api/admin/managers").set(auth(admin.token)).send(managerBody(hotel.id));
    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "manager@test.local", password: "Password123" });
    const token = login.body.data.token as string;

    const ownHotel = await request(app).put(`/api/hotels/${hotel.id}`).set(auth(token)).send({ description: "Mine" });
    const foreignHotel = await request(app)
      .put(`/api/hotels/${otherHotel.id}`)
      .set(auth(token))
      .send({ description: "Not mine" });

    expect(login.status).toBe(200);
    expect(ownHotel.status).toBe(200);
    expect(foreignHotel.status).toBe(404);
  });

  it("rejects a duplicate e-mail (409), an unknown hotel (404) and a weak password (400)", async () => {
    const hotel = await createHotel();
    const admin = await createUser("ADMIN");
    const post = (body: object) => request(app).post("/api/admin/managers").set(auth(admin.token)).send(body);

    const first = await post(managerBody(hotel.id));
    const duplicate = await post(managerBody(hotel.id));
    const unknownHotel = await post({ ...managerBody(hotel.id), email: "other@test.local", hotelId: 999999 });
    const weakPassword = await post({ ...managerBody(hotel.id), email: "weak@test.local", password: "abc" });

    expect([first.status, duplicate.status, unknownHotel.status, weakPassword.status]).toEqual([201, 409, 404, 400]);
  });

  it("is admin-only", async () => {
    const hotel = await createHotel();
    const manager = await createUser("MANAGER", { hotelId: hotel.id });
    const guest = await createUser("USER");
    const usersBefore = await prisma.user.count();

    const asManager = await request(app).post("/api/admin/managers").set(auth(manager.token)).send(managerBody(hotel.id));
    const asGuest = await request(app).post("/api/admin/managers").set(auth(guest.token)).send(managerBody(hotel.id));
    const anonymous = await request(app).post("/api/admin/managers").send(managerBody(hotel.id));

    expect([asManager.status, asGuest.status, anonymous.status]).toEqual([403, 403, 401]);
    expect(await prisma.user.count()).toBe(usersBefore);
  });
});