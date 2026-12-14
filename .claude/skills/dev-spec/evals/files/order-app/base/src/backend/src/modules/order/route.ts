import { Hono } from "hono";
import { requireAuth } from "../../auth";
import { listOrders } from "./service";

export const orderRoute = new Hono().get("/orders", requireAuth, async (c) => {
  const orders = await listOrders(c.get("userId"));
  return c.json(orders.map((o) => ({ id: o.id, total: o.total, createdAt: o.createdAt.toISOString() })));
});
