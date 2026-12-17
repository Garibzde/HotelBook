import { createRequire } from "node:module";
import { Router } from "express";
import { openapi } from "../lib/openapi.js";

const require = createRequire(import.meta.url);
const router = Router();

router.get("/openapi.json", (_req, res) => res.json(openapi));
router.get("/docs/swagger-ui.css", (_req, res) => res.sendFile(require.resolve("swagger-ui-dist/swagger-ui.css")));
router.get("/docs/swagger-ui-bundle.js", (_req, res) => res.sendFile(require.resolve("swagger-ui-dist/swagger-ui-bundle.js")));
router.get("/docs/init.js", (_req, res) => {
  res.type("js").send(`SwaggerUIBundle({
    url: "/openapi.json",
    dom_id: "#swagger-ui",
    validatorUrl: null,
    persistAuthorization: false
  });`);
});
router.get("/docs", (_req, res) => {
  res.type("html").send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>HotelBook API documentation</title>
    <link rel="stylesheet" href="/docs/swagger-ui.css">
    <script src="/docs/swagger-ui-bundle.js" defer></script>
    <script src="/docs/init.js" defer></script>
  </head>
  <body><div id="swagger-ui"></div></body>
</html>`);
});

export default router;
