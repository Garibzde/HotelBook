import request from "supertest";
import type { Response } from "supertest";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { auth, createHotel, createUser } from "./helpers/factories.js";

const names = (res: Response) => res.body.data.map((hotel: { name: string }) => hotel.name);

const hotelBody = { name: "New Hotel", city: "Baku", address: "Seaside Boulevard 10", stars: 4 };

async function setupManagers() {
  const hotel = await createHotel({ name: "Own Hotel" });
  const otherHotel = await createHotel({ name: "Other Hotel" });
  const manager = await createUser("MANAGER", { hotelId: hotel.id });
  const otherManager = await createUser("MANAGER", { hotelId: otherHotel.id });
  const admin = await createUser("ADMIN");
  const guest = await createUser("USER");

  return { hotel, otherHotel, manager, otherManager, admin, guest };
}

describe("GET /api/hotels", () => {
  it("lists only active hotels and hides inactive ones everywhere (rule 4)", async () => {
    const visible = await createHotel({ name: "Visible Hotel" });
    const hidden = await createHotel({ name: "Hidden Hotel", isActive: false });

    const list = await request(app).get("/api/hotels");
    const detailVisible = await request(app).get(`/api/hotels/${visible.id}`);
    const detailHidden = await request(app).get(`/api/hotels/${hidden.id}`);

    expect(list.status).toBe(200);
    expect(names(list)).toEqual(["Visible Hotel"]);
    expect(list.body.meta.total).toBe(1);
    expect(detailVisible.status).toBe(200);
    expect(detailHidden.status).toBe(404);
  });

  it("filters by city (any letter case), stars and search text", async () => {
    await createHotel({ name: "Caspian Palace", city: "Baku", stars: 5 });
    await createHotel({ name: "Mountain Resort", city: "Gabala", stars: 4 });
    await createHotel({ name: "Old Town Inn", city: "Sheki", stars: 3 });

    const byCity = await request(app).get("/api/hotels?city=baku");
    const byStars = await request(app).get("/api/hotels?stars=4");
    const bySearch = await request(app).get("/api/hotels?search=old");

    expect(names(byCity)).toEqual(["Caspian Palace"]);
    expect(names(byStars)).toEqual(["Mountain Resort"]);
    expect(names(bySearch)).toEqual(["Old Town Inn"]);
  });

  it("sorts and paginates", async () => {
    await createHotel({ name: "B Hotel" });
    await createHotel({ name: "A Hotel" });
    await createHotel({ name: "C Hotel" });

    const first = await request(app).get("/api/hotels?sort=name&order=asc&limit=2&page=1");
    const second = await request(app).get("/api/hotels?sort=name&order=asc&limit=2&page=2");

    expect(names(first)).toEqual(["A Hotel", "B Hotel"]);
    expect(names(second)).toEqual(["C Hotel"]);
    expect(first.body.meta).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2 });
  });

  it.each(["sort=passwordHash", "limit=500", "stars=9", "page=0", "order=sideways"])(
    "rejects the invalid query %s with 400",
    async (query) => {
      const res = await request(app).get(`/api/hotels?${query}`);

      expect(res.status).toBe(400);
      expect(res.body.code).toBe("VALIDATION_ERROR");
    },
  );

  it("returns 400 for a non-numeric id and 404 for an unknown id", async () => {
    const invalid = await request(app).get("/api/hotels/abc");
    const unknown = await request(app).get("/api/hotels/999999");

    expect(invalid.status).toBe(400);
    expect(unknown.status).toBe(404);
  });
});

describe("POST /api/hotels", () => {
  it("is admin-only", async () => {
    const { manager, admin, guest } = await setupManagers();

    const asAdmin = await request(app).post("/api/hotels").set(auth(admin.token)).send(hotelBody);
    const asManager = await request(app).post("/api/hotels").set(auth(manager.token)).send(hotelBody);
    const asGuest = await request(app).post("/api/hotels").set(auth(guest.token)).send(hotelBody);
    const anonymous = await request(app).post("/api/hotels").send(hotelBody);

    expect([asAdmin.status, asManager.status, asGuest.status, anonymous.status]).toEqual([201, 403, 403, 401]);
    expect(await prisma.hotel.count({ where: { name: hotelBody.name } })).toBe(1);
  });

  it("validates the body", async () => {
    const { admin } = await setupManagers();

    const res = await request(app)
      .post("/api/hotels")
      .set(auth(admin.token))
      .send({ name: "X", city: "B", address: "ab", stars: 9 });

    const fields = res.body.details.map((detail: { field: string }) => detail.field);

    expect(res.status).toBe(400);
    expect(fields).toEqual(expect.arrayContaining(["name", "city", "address", "stars"]));
  });
});

describe("PUT /api/hotels/:id", () => {
  it("lets the hotel's manager edit it but never change isActive (rule 7)", async () => {
    const { hotel, manager } = await setupManagers();

    const res = await request(app)
      .put(`/api/hotels/${hotel.id}`)
      .set(auth(manager.token))
      .send({ description: "Updated by manager", isActive: false });

    expect(res.status).toBe(200);
    expect(res.body.data.description).toBe("Updated by manager");
    expect(res.body.data.isActive).toBe(true);
  });

  it("returns 404 to the manager of another hotel and leaves the hotel unchanged (rule 7)", async () => {
    const { hotel, otherManager } = await setupManagers();

    const res = await request(app)
      .put(`/api/hotels/${hotel.id}`)
      .set(auth(otherManager.token))
      .send({ description: "Hack attempt" });

    expect(res.status).toBe(404);
    const saved = await prisma.hotel.findUniqueOrThrow({ where: { id: hotel.id } });
    expect(saved.description).toBeNull();
  });

  it("lets an admin edit any hotel, rejects empty bodies and forbids guests", async () => {
    const { hotel, admin, guest } = await setupManagers();

    const asAdmin = await request(app).put(`/api/hotels/${hotel.id}`).set(auth(admin.token)).send({ stars: 5 });
    const empty = await request(app).put(`/api/hotels/${hotel.id}`).set(auth(admin.token)).send({});
    const asGuest = await request(app).put(`/api/hotels/${hotel.id}`).set(auth(guest.token)).send({ stars: 1 });
    const unknown = await request(app).put("/api/hotels/999999").set(auth(admin.token)).send({ stars: 5 });

    expect([asAdmin.status, empty.status, asGuest.status, unknown.status]).toEqual([200, 400, 403, 404]);
  });
});

describe("PATCH /api/hotels/:id/status", () => {
  it("is admin-only and a deactivated hotel disappears but is never deleted (rules 4 and 12)", async () => {
    const { hotel, manager, admin } = await setupManagers();

    const asManager = await request(app)
      .patch(`/api/hotels/${hotel.id}/status`)
      .set(auth(manager.token))
      .send({ isActive: false });
    const deactivated = await request(app)
      .patch(`/api/hotels/${hotel.id}/status`)
      .set(auth(admin.token))
      .send({ isActive: false });
    const listAfter = await request(app).get("/api/hotels");
    const detailAfter = await request(app).get(`/api/hotels/${hotel.id}`);

    expect(asManager.status).toBe(403);
    expect(deactivated.status).toBe(200);
    expect(names(listAfter)).not.toContain("Own Hotel");
    expect(detailAfter.status).toBe(404);
    expect(await prisma.hotel.findUnique({ where: { id: hotel.id } })).not.toBeNull();

    await request(app).patch(`/api/hotels/${hotel.id}/status`).set(auth(admin.token)).send({ isActive: true });
    const detailAgain = await request(app).get(`/api/hotels/${hotel.id}`);

    expect(detailAgain.status).toBe(200);
  });
});