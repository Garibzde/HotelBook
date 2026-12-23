import { MAX_IMAGES } from "../config/limits.js";

const id = { type: "integer", minimum: 1, maximum: 2_147_483_647 };
const date = { type: "string", format: "date" };
const string = { type: "string" };
const boolean = { type: "boolean" };
const price = { type: "number", minimum: 0, exclusiveMinimum: true, maximum: 100_000 };
const money = { type: "string", example: "240.00" };
const city = { type: "string", minLength: 1 };
const order = { type: "string", enum: ["asc", "desc"] };
const roomType = { type: "string", enum: ["SINGLE", "DOUBLE", "TWIN", "SUITE", "FAMILY"] };
const bookingStatus = {
  type: "string", enum: ["PENDING", "CONFIRMED", "CANCELLED", "CHECKED_IN", "COMPLETED"],
};
const object = (properties: Record<string, object>, required: string[] = []) => ({
  type: "object", properties, ...(required.length > 0 && { required }),
});
const json = (schema: object) => ({ "application/json": { schema } });
const body = (schema: object) => ({ required: true, content: json(schema) });
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const query = (name: string, schema: object, required = false) => ({ name, in: "query", required, schema });
const pathId = (name = "id") => ({ name, in: "path", required: true, schema: id });
const pagination = [query("page", { ...id, default: 1 }), query("limit", { ...id, maximum: 50, default: 10 })];
const bookingFilters = [
  ...pagination, query("status", bookingStatus), query("from", date), query("to", date),
  query("sort", { type: "string", enum: ["createdAt", "checkIn"] }), query("order", order),
];
const roomFilters = [
  ...pagination, query("type", roomType), query("maxPrice", price),
  query("sort", { type: "string", enum: ["price", "capacity", "name"] }), query("order", order),
];
const hotelFields = { name: string, city, address: string, description: string, stars: { ...id, maximum: 5 }, phone: string };
const roomFields = {
  roomNumber: string, name: string, type: roomType, pricePerNight: price,
  capacity: { ...id, maximum: 10 }, description: string,
};
const email = { type: "string", format: "email" };
const credentials = { email, password: { type: "string", format: "password" } };
const uploads = {
  required: true,
  content: {
    "multipart/form-data": { schema: object({ images: {
      type: "array", minItems: 1, maxItems: MAX_IMAGES, items: { type: "string", format: "binary" },
    } }, ["images"]) },
  },
};
const errors: Record<number, string> = {
  400: "Invalid request", 401: "Authentication required", 403: "Role is forbidden",
  404: "Resource not found", 409: "Conflicting state", 413: "Payload too large", 429: "Rate limit exceeded", 503: "Email is not configured",
};
function response(description: string, data: object = {}, paginated = false) {
  return {
    description,
    content: json(object({
      success: { type: "boolean", enum: [true] }, message: string,
      data: paginated ? { type: "array", items: data } : data,
      ...(paginated && { meta: object({ page: id, limit: id, total: { type: "integer" }, totalPages: { type: "integer" } }) }),
    }, ["success", "message", "data"])),
  };
}

function operation(tag: string, summary: string, options: {
  roles?: string; requestBody?: object; parameters?: object[]; data?: object;
  paginated?: boolean; success?: Record<string, object>; errors?: number[]; webhook?: boolean;
} = {}) {
  const failureCodes = [...new Set([...(options.errors ?? []), ...(options.roles ? [401, 403] : []), ...(tag === "Health" ? [] : [429])])];
  return {
    tags: [tag], summary,
    ...(options.roles && { description: `Access: ${options.roles}.`, security: [{ bearerAuth: [] }] }),
    ...(options.webhook && { security: [{ paymentSignature: [] }] }),
    ...(options.requestBody && { requestBody: options.requestBody }),
    ...(options.parameters && { parameters: options.parameters }),
    responses: {
      ...(options.success ?? { "200": response("Success", options.data, options.paginated) }),
      ...Object.fromEntries(failureCodes.map((code) => [code, { description: errors[code], content: json(ref("Error")) }])),
    },
  };
}

export const openapi = {
  openapi: "3.0.3",
  info: { title: "HotelBook API", version: "1.0.0", description: "Multi-hotel reservation API with mock payments." },
  servers: [{ url: "/api" }],
  paths: {
    "/health": { get: operation("Health", "Check API availability") },
    "/auth/register": { post: operation("Auth", "Register as a guest", {
      requestBody: body(object({ ...credentials, name: string }, ["name", "email", "password"])),
      success: { "201": response("Registered", ref("Session")) }, errors: [400, 409],
    }) },
    "/auth/login": { post: operation("Auth", "Sign in", {
      requestBody: body(object(credentials, ["email", "password"])), data: ref("Session"), errors: [400, 401],
    }) },
    "/auth/forgot-password": { post: operation("Auth", "Email a password reset link to a guest", {
      requestBody: body(object({ email }, ["email"])), data: { nullable: true }, errors: [400, 503],
    }) },
    "/auth/reset-password": { post: operation("Auth", "Set a new password with the emailed token", {
      requestBody: body(object({ token: string, password: credentials.password }, ["token", "password"])), data: { nullable: true }, errors: [400],
    }) },
    "/auth/me": { get: operation("Auth", "Get current account", { roles: "Any signed-in user", data: ref("User") }) },
    "/hotels": {
      get: operation("Hotels", "List active hotels", { paginated: true, parameters: [...pagination,
        query("city", city), query("stars", { ...id, maximum: 5 }), query("search", string),
        query("sort", { type: "string", enum: ["name", "stars", "createdAt"] }), query("order", order)], errors: [400] }),
      post: operation("Hotels", "Create hotel", { roles: "ADMIN", requestBody: body(object(hotelFields, ["name", "city", "address", "stars"])), success: { "201": response("Hotel created") }, errors: [400] }),
    },
    "/hotels/{id}": {
      parameters: [pathId()],
      get: operation("Hotels", "Get active hotel", { errors: [400, 404] }),
      put: operation("Hotels", "Update hotel", { roles: "ADMIN or assigned MANAGER", requestBody: body(object(hotelFields)), errors: [400, 404] }),
    },
    "/hotels/{id}/status": { parameters: [pathId()], patch: operation("Hotels", "Set hotel visibility", { roles: "ADMIN", requestBody: body(object({ isActive: boolean }, ["isActive"])), errors: [400, 404] }) },
    "/hotels/{id}/reviews": { parameters: [pathId()], get: operation("Hotels", "List hotel reviews", { paginated: true, parameters: pagination, errors: [400, 404] }) },
    "/hotels/{id}/images": { parameters: [pathId()], post: operation("Hotels", "Upload hotel images", { roles: "ADMIN or assigned MANAGER", requestBody: uploads, success: { "201": response("Images uploaded") }, errors: [400, 404, 409, 413] }) },
    "/hotels/{hotelId}/rooms": {
      parameters: [pathId("hotelId")],
      get: operation("Rooms", "List active rooms in a hotel", { paginated: true, parameters: [...roomFilters, query("capacity", id)], errors: [400, 404] }),
      post: operation("Rooms", "Create room", { roles: "ADMIN or assigned MANAGER", requestBody: body(object(roomFields, ["roomNumber", "name", "type", "pricePerNight", "capacity"])), success: { "201": response("Room created") }, errors: [400, 404, 409] }),
    },
    "/rooms/available": { get: operation("Rooms", "Search by dates and guest count", {
      paginated: true, parameters: [...roomFilters, query("city", city), query("hotelId", id), query("checkIn", date, true), query("checkOut", date, true), query("guests", { ...id, maximum: 10 }, true)], errors: [400],
    }) },
    "/rooms/{id}": {
      parameters: [pathId()],
      get: operation("Rooms", "Get active room", { errors: [400, 404] }),
      put: operation("Rooms", "Update room", { roles: "ADMIN or assigned MANAGER", requestBody: body(object(roomFields)), errors: [400, 404, 409] }),
    },
    "/rooms/{id}/status": { parameters: [pathId()], patch: operation("Rooms", "Set room visibility", { roles: "ADMIN or assigned MANAGER", requestBody: body(object({ isActive: boolean }, ["isActive"])), errors: [400, 404] }) },
    "/rooms/{id}/images": { parameters: [pathId()], post: operation("Rooms", "Upload room images", { roles: "ADMIN or assigned MANAGER", requestBody: uploads, success: { "201": response("Images uploaded") }, errors: [400, 404, 409, 413] }) },
    "/bookings": {
      get: operation("Bookings", "List all reservations", { roles: "ADMIN", paginated: true, parameters: [...bookingFilters, query("hotelId", id), query("userId", id)], errors: [400] }),
      post: operation("Bookings", "Reserve an available room", { roles: "USER", requestBody: body(object({ roomId: id, checkIn: date, checkOut: date, guests: { ...id, maximum: 10 } }, ["roomId", "checkIn", "checkOut", "guests"])), success: { "201": response("Booking created", ref("Booking")) }, errors: [400, 404, 409] }),
    },
    "/bookings/my": { get: operation("Bookings", "List own reservations", { roles: "USER", paginated: true, parameters: bookingFilters, errors: [400] }) },
    "/bookings/{id}": { parameters: [pathId()], get: operation("Bookings", "Get reservation details", { roles: "Owner, ADMIN, or assigned MANAGER", data: ref("Booking"), errors: [400, 404] }) },
    "/bookings/{id}/cancel": { parameters: [pathId()], patch: operation("Bookings", "Cancel own reservation before check-in", { roles: "USER and booking owner", data: ref("Booking"), errors: [400, 404, 409] }) },
    "/bookings/{id}/status": { parameters: [pathId()], patch: operation("Bookings", "Record check-in or completion, or confirm a legacy booking without a payment window", {
      roles: "ADMIN or assigned MANAGER", requestBody: body(object({ status: { type: "string", enum: ["CONFIRMED", "CHECKED_IN", "COMPLETED"] } }, ["status"])), data: ref("Booking"), errors: [400, 404, 409],
    }) },
    "/bookings/{id}/review": { parameters: [pathId()], post: operation("Bookings", "Review own completed reservation", { roles: "USER and booking owner", requestBody: body(object({ rating: { ...id, maximum: 5 }, comment: string }, ["rating"])), success: { "201": response("Review created") }, errors: [400, 404, 409] }) },
    "/bookings/{id}/pay": { parameters: [pathId()], post: operation("Payments", "Start or retrieve a pending mock payment", {
      roles: "USER and booking owner", success: { "200": response("Payment already pending", ref("Payment")), "201": response("Payment started", ref("Payment")) }, errors: [400, 404, 409],
    }) },
    "/bookings/{id}/pay/card": { parameters: [pathId()], post: operation("Payments", "Pay with a test card and confirm the booking", {
      roles: "USER and booking owner", requestBody: body(ref("CardPayment")),
      data: { allOf: [ref("Payment"), object({ confirmationEmailQueued: boolean }, ["confirmationEmailQueued"])] }, errors: [400, 404, 409],
    }) },
    "/payments/webhook": { post: operation("Payments", "Apply a signed mock payment result", {
      webhook: true, requestBody: body(ref("PaymentWebhook")), data: object({ eventId: string, duplicate: boolean }, ["eventId", "duplicate"]), errors: [400, 404, 409, 413],
    }) },
    "/manager/bookings": { get: operation("Bookings", "List reservations for the assigned hotel", { roles: "MANAGER", paginated: true, parameters: bookingFilters, errors: [400] }) },
    "/admin/managers": { post: operation("Admin", "Create a manager for a hotel", { roles: "ADMIN", requestBody: body(object({ ...credentials, name: string, hotelId: id }, ["name", "email", "password", "hotelId"])), success: { "201": response("Manager created", ref("User")) }, errors: [400, 404, 409] }) },
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      paymentSignature: { type: "apiKey", in: "header", name: "X-Payment-Signature", description: "Hex HMAC-SHA256 of the exact UTF-8 request body." },
    },
    schemas: {
      Error: object({ success: { type: "boolean", enum: [false] }, message: string, code: string }, ["success", "message", "code"]),
      User: object({ id, name: string, email, role: { type: "string", enum: ["USER", "MANAGER", "ADMIN"] }, managedHotelId: { ...id, nullable: true } }),
      Session: object({ user: ref("User"), token: string }, ["user", "token"]),
      Booking: object({ id, userId: id, roomId: id, checkIn: { type: "string", format: "date-time" }, checkOut: { type: "string", format: "date-time" }, guests: id, totalPrice: money, status: bookingStatus, expiresAt: { type: "string", format: "date-time", nullable: true }, room: { type: "object" }, review: { ...object({ rating: { ...id, maximum: 5 }, comment: { ...string, nullable: true } }), nullable: true } }),
      Payment: object({ id, bookingId: id, amount: money, provider: { type: "string", example: "mock" }, status: { type: "string", enum: ["PENDING", "PAID", "FAILED", "REFUNDED"] } }),
      CardPayment: { ...object({ cardNumber: { ...string, example: "4242 4242 4242 4242", description: "Test cards only. 4000 0000 0000 0002 is declined." }, cardHolder: { ...string, minLength: 2, maxLength: 80 }, expiry: { ...string, example: "12/30" }, cvc: { ...string, example: "123" } }, ["cardNumber", "cardHolder", "expiry", "cvc"]), additionalProperties: false },
      PaymentWebhook: { ...object({ eventId: { ...string, minLength: 1, maxLength: 128, example: "mock-event-1" }, paymentId: id, status: { type: "string", enum: ["PAID", "FAILED"] } }, ["eventId", "paymentId", "status"]), additionalProperties: false },
    },
  },
};

