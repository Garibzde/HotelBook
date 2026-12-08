import type { Request, Response } from "express";
import { BadRequestError } from "../lib/errors.js";
import { sendSuccess } from "../utils/response.js";
import { validate } from "../utils/validate.js";
import { idParamSchema } from "../schemas/common.schema.js";
import * as imageService from "../services/image.service.js";

function getUploadedFiles(req: Request): Express.Multer.File[] {
  const files = Array.isArray(req.files) ? req.files : [];

  if (files.length === 0) {
    throw new BadRequestError("At least one image file is required (form field name: images)");
  }

  return files;
}

export async function uploadHotelImages(req: Request, res: Response) {
  const { id } = validate(idParamSchema, req.params);
  const files = getUploadedFiles(req);
  const images = await imageService.addHotelImages(req.user!, id, files);
  sendSuccess(res, images, `${images.length} image(s) uploaded`, 201);
}

export async function uploadRoomImages(req: Request, res: Response) {
  const { id } = validate(idParamSchema, req.params);
  const files = getUploadedFiles(req);
  const images = await imageService.addRoomImages(req.user!, id, files);
  sendSuccess(res, images, `${images.length} image(s) uploaded`, 201);
}