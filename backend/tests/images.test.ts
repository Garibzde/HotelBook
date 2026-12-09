import { readdir, rm } from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import app from "../src/app.js";
import { env } from "../src/config/env.js";
import { MAX_IMAGES } from "../src/config/limits.js";
import { prisma } from "../src/lib/prisma.js";
import { auth, createHotel, createRoom, createUser } from "./helpers/factories.js";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

type UploadFile = { buffer: Buffer; filename?: string; contentType?: string };

const pngs = (count: number): UploadFile[] => Array.from({ length: count }, () => ({ buffer: PNG }));

function upload(url: string, token: string | null, files: UploadFile[], field = "images") {
  let req = request(app).post(url);

  if (token) {
    req = req.set(auth(token));
  }

  for (const file of files) {
    req = req.attach(field, file.buffer, {
      filename: file.filename ?? "photo.png",
      contentType: file.contentType ?? "image/png",
    });
  }

  return req;
}

const uploadDir = () => path.resolve(env.UPLOAD_DIR);

async function storedFiles() {
  return readdir(uploadDir()).catch(() => [] as string[]);
}

afterEach(async () => {
  if (!path.basename(uploadDir()).includes("test")) {
    throw new Error("Refusing to delete a non-test upload directory");
  }

  await rm(uploadDir(), { recursive: true, force: true });
});

async function setup() {
  const hotel = await createHotel();
  const room = await createRoom(hotel.id);
  const otherHotel = await createHotel();
  const manager = await createUser("MANAGER", { hotelId: hotel.id });
  const otherManager = await createUser("MANAGER", { hotelId: otherHotel.id });
  const admin = await createUser("ADMIN");
  const guest = await createUser("USER");

  return { hotel, room, manager, otherManager, admin, guest };
}

describe("uploading images", () => {
  it("stores an image under a random name and serves it", async () => {
    const { hotel, manager } = await setup();

    const res = await upload(`/api/hotels/${hotel.id}/images`, manager.token, [
      { buffer: PNG, filename: "../../evil.png" },
    ]);

    expect(res.status).toBe(201);
    expect(res.body.data).toHaveLength(1);

    const { url } = res.body.data[0];
    expect(url).toMatch(/^\/uploads\/[0-9a-f-]{36}\.png$/);
    expect(await storedFiles()).toHaveLength(1);

    const served = await request(app).get(url);
    expect(served.status).toBe(200);
    expect(served.headers["content-type"]).toBe("image/png");
    expect(served.headers["cross-origin-resource-policy"]).toBe("cross-origin");

    const detail = await request(app).get(`/api/hotels/${hotel.id}`);
    expect(detail.body.data.images).toHaveLength(1);
  });

  it("accepts several images in one request for hotels and rooms", async () => {
    const { hotel, room, manager } = await setup();

    const hotelImages = await upload(`/api/hotels/${hotel.id}/images`, manager.token, pngs(3));
    const roomImages = await upload(`/api/rooms/${room.id}/images`, manager.token, pngs(2));

    expect(hotelImages.status).toBe(201);
    expect(hotelImages.body.data).toHaveLength(3);
    expect(roomImages.status).toBe(201);
    expect(await prisma.image.count({ where: { hotelId: hotel.id } })).toBe(3);
    expect(await prisma.image.count({ where: { roomId: room.id } })).toBe(2);
  });

  it("is only for the owning manager and admins (rule 7)", async () => {
    const { hotel, room, manager, otherManager, admin, guest } = await setup();

    const statuses = [
      (await upload(`/api/hotels/${hotel.id}/images`, manager.token, pngs(1))).status,
      (await upload(`/api/hotels/${hotel.id}/images`, otherManager.token, pngs(1))).status,
      (await upload(`/api/hotels/${hotel.id}/images`, admin.token, pngs(1))).status,
      (await upload(`/api/hotels/${hotel.id}/images`, guest.token, pngs(1))).status,
      (await upload(`/api/hotels/${hotel.id}/images`, null, pngs(1))).status,
      (await upload(`/api/rooms/${room.id}/images`, otherManager.token, pngs(1))).status,
    ];

    expect(statuses).toEqual([201, 404, 201, 403, 401, 404]);
    expect(await storedFiles()).toHaveLength(2);
  });
});

describe("image limit (rule 13)", () => {
  it(`allows up to ${MAX_IMAGES} images in total and rejects the next one`, async () => {
    const { room, manager } = await setup();
    const url = `/api/rooms/${room.id}/images`;

    const first = await upload(url, manager.token, pngs(MAX_IMAGES - 3));
    const second = await upload(url, manager.token, pngs(3));
    const overflow = await upload(url, manager.token, pngs(1));

    expect([first.status, second.status, overflow.status]).toEqual([201, 201, 409]);
    expect(await prisma.image.count({ where: { roomId: room.id } })).toBe(MAX_IMAGES);
    expect(await storedFiles()).toHaveLength(MAX_IMAGES);
  });

  it("accepts a request entirely or rejects it entirely", async () => {
    const { room, manager } = await setup();
    const url = `/api/rooms/${room.id}/images`;

    await upload(url, manager.token, pngs(MAX_IMAGES - 1));
    const tooMany = await upload(url, manager.token, pngs(2));

    expect(tooMany.status).toBe(409);
    expect(await prisma.image.count({ where: { roomId: room.id } })).toBe(MAX_IMAGES - 1);
    expect(await storedFiles()).toHaveLength(MAX_IMAGES - 1);
  });

  it(`rejects more than ${MAX_IMAGES} files in one request with 400`, async () => {
    const { room, manager } = await setup();

    const res = await upload(`/api/rooms/${room.id}/images`, manager.token, pngs(MAX_IMAGES + 1));

    expect(res.status).toBe(400);
    expect(await prisma.image.count()).toBe(0);
    expect(await storedFiles()).toHaveLength(0);
  });

  it("never exceeds the limit when uploads arrive at the same time", async () => {
    const { room, manager } = await setup();
    const perRequest = 2;
    const expectedSuccesses = Math.floor(MAX_IMAGES / perRequest);

    const responses = await Promise.all(
      Array.from({ length: expectedSuccesses + 2 }, () =>
        upload(`/api/rooms/${room.id}/images`, manager.token, pngs(perRequest)),
      ),
    );

    const statuses = responses.map((res) => res.status);

    expect(statuses.filter((status) => status === 201)).toHaveLength(expectedSuccesses);
    expect(statuses.filter((status) => status === 409)).toHaveLength(2);
    expect(await prisma.image.count({ where: { roomId: room.id } })).toBe(expectedSuccesses * perRequest);
    expect(await storedFiles()).toHaveLength(expectedSuccesses * perRequest);
  });
});

describe("file validation", () => {
  it("rejects a file whose content is not an image even if it claims to be a JPEG", async () => {
    const { hotel, manager } = await setup();

    const res = await upload(`/api/hotels/${hotel.id}/images`, manager.token, [
      { buffer: Buffer.from("this is not an image"), filename: "fake.jpg", contentType: "image/jpeg" },
    ]);

    expect(res.status).toBe(400);
    expect(await storedFiles()).toHaveLength(0);
  });

  it("stores nothing when one file of the request is invalid", async () => {
    const { hotel, manager } = await setup();

    const res = await upload(`/api/hotels/${hotel.id}/images`, manager.token, [
      { buffer: PNG },
      { buffer: Buffer.from("not an image"), filename: "fake.jpg", contentType: "image/jpeg" },
      { buffer: PNG },
    ]);

    expect(res.status).toBe(400);
    expect(await prisma.image.count()).toBe(0);
    expect(await storedFiles()).toHaveLength(0);
  });

  it("rejects non-image MIME types with 400", async () => {
    const { hotel, manager } = await setup();

    const res = await upload(`/api/hotels/${hotel.id}/images`, manager.token, [
      { buffer: Buffer.from("just text"), filename: "note.txt", contentType: "text/plain" },
    ]);

    expect(res.status).toBe(400);
  });

  it("rejects a file that is too large with 413", async () => {
    const { hotel, manager } = await setup();
    const tooLarge = Buffer.alloc(env.MAX_UPLOAD_SIZE_MB * 1024 * 1024 + 1);

    const res = await upload(`/api/hotels/${hotel.id}/images`, manager.token, [
      { buffer: tooLarge, filename: "big.jpg", contentType: "image/jpeg" },
    ]);

    expect(res.status).toBe(413);
    expect(await storedFiles()).toHaveLength(0);
  });

  it("rejects a wrong field name and a request without files with 400", async () => {
    const { hotel, manager } = await setup();

    const wrongField = await upload(`/api/hotels/${hotel.id}/images`, manager.token, pngs(1), "image");
    const noFiles = await upload(`/api/hotels/${hotel.id}/images`, manager.token, []);

    expect([wrongField.status, noFiles.status]).toEqual([400, 400]);
    expect(await storedFiles()).toHaveLength(0);
  });
});