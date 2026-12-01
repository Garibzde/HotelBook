import { z } from "zod";
import { emailSchema, nameSchema, passwordSchema } from "./auth.schema.js";

export const createManagerSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  hotelId: z.number().int().positive(),
});

export type CreateManagerInput = z.infer<typeof createManagerSchema>;