import type { Request, Response } from "express";
import { sendSuccess } from "../utils/response.js";
import { validate } from "../utils/validate.js";
import { idParamSchema } from "../schemas/common.schema.js";
import { createReviewSchema, listReviewsQuerySchema } from "../schemas/review.schema.js";
import * as reviewService from "../services/review.service.js";

export async function createReview(req: Request, res: Response) {
  const { id } = validate(idParamSchema, req.params);
  const input = validate(createReviewSchema, req.body);
  const review = await reviewService.createReview(req.user!.sub, id, input);
  sendSuccess(res, review, "Review created", 201);
}

export async function listHotelReviews(req: Request, res: Response) {
  const { id } = validate(idParamSchema, req.params);
  const query = validate(listReviewsQuerySchema, req.query);
  const { items, meta } = await reviewService.listHotelReviews(id, query);
  sendSuccess(res, items, "OK", 200, meta);
}