import type { Request, Response } from "express";
import { sendSuccess } from "../utils/response.js";
import { validate } from "../utils/validate.js";
import { createManagerSchema } from "../schemas/admin.schema.js";
import * as adminService from "../services/admin.service.js";

export async function createManager(req: Request, res: Response) {
  const input = validate(createManagerSchema, req.body);
  const manager = await adminService.createManager(input);
  sendSuccess(res, manager, "Manager created", 201);
}