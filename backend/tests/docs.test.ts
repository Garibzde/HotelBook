import request from "supertest";
import { expect, it } from "vitest";
import app from "../src/app.js";

it("serves the OpenAPI contract and self-hosted Swagger UI", async () => {
  const [spec, page, script, css, bundle] = await Promise.all([
    request(app).get("/openapi.json"),
    request(app).get("/docs"),
    request(app).get("/docs/init.js"),
    request(app).get("/docs/swagger-ui.css"),
    request(app).get("/docs/swagger-ui-bundle.js"),
  ]);

  expect(spec.status).toBe(200);
  expect(spec.body.openapi).toBe("3.0.3");
  expect(spec.body.paths["/payments/webhook"].post.security).toEqual([{ paymentSignature: [] }]);
  expect(spec.body.paths["/bookings/{id}/pay"].post.responses).toHaveProperty("201");
  expect(spec.body.paths["/bookings/{id}/pay/card"].post.security).toEqual([{ bearerAuth: [] }]);
  expect(page.status).toBe(200);
  expect(page.text).toContain("/docs/init.js");
  expect(page.headers["content-security-policy"]).toContain("script-src 'self'");
  expect(script.status).toBe(200);
  expect(script.text).toContain("/openapi.json");
  expect(css.status).toBe(200);
  expect(bundle.status).toBe(200);
});
