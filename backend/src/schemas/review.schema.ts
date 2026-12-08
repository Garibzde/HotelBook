import { z } from "zod";
import { paginationQuerySchema } from "./common.schema.js";

export const createReviewSchema = z.object({
  rating: z
    .number()
    .int("Rating must be a whole number")
    .min(1, "Rating must be between 1 and 5")
    .max(5, "Rating must be between 1 and 5"),
  comment: z.string().trim().min(1, "Comment cannot be empty").max(1000).optional(),
});

export const listReviewsQuerySchema = paginationQuerySchema;

export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type ListReviewsQuery = z.infer<typeof listReviewsQuerySchema>;