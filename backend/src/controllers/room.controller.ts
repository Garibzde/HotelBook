import type { Request, Response } from "express";
import { sendSuccess } from "../utils/response.js";
import { validate } from "../utils/validate.js";
import { idParamSchema } from "../schemas/common.schema.js";
import {
  createRoomSchema,
  hotelIdParamSchema,
  listRoomsQuerySchema,
  roomStatusSchema,
  updateRoomSchema,
  availableRoomsQuerySchema
} from "../schemas/room.schema.js";
import * as roomService from "../services/room.service.js";

export async function listRoomsByHotel(req: Request, res: Response) {
  const { hotelId } = validate(hotelIdParamSchema, req.params);
  const query = validate(listRoomsQuerySchema, req.query);
  const { items, meta } = await roomService.listRoomsByHotel(hotelId, query);
  sendSuccess(res, items, "OK", 200, meta);
}

export async function getRoom(req: Request, res: Response) {
  const { id } = validate(idParamSchema, req.params);
  const room = await roomService.getRoom(id);
  sendSuccess(res, room);
}

export async function createRoom(req: Request, res: Response) {
  const { hotelId } = validate(hotelIdParamSchema, req.params);
  const input = validate(createRoomSchema, req.body);
  const room = await roomService.createRoom(req.user!, hotelId, input);
  sendSuccess(res, room, "Room created", 201);
}

export async function updateRoom(req: Request, res: Response) {
  const { id } = validate(idParamSchema, req.params);
  const input = validate(updateRoomSchema, req.body);
  const room = await roomService.updateRoom(req.user!, id, input);
  sendSuccess(res, room, "Room updated");
}

export async function setRoomStatus(req: Request, res: Response) {
  const { id } = validate(idParamSchema, req.params);
  const { isActive } = validate(roomStatusSchema, req.body);
  const room = await roomService.setRoomStatus(req.user!, id, isActive);
  sendSuccess(res, room, isActive ? "Room activated" : "Room deactivated");
}
export async function listAvailableRooms(req: Request, res: Response) {
  const query = validate(availableRoomsQuerySchema, req.query);
  const { items, meta } = await roomService.listAvailableRooms(query);
  sendSuccess(res, items, "OK", 200, meta);
}