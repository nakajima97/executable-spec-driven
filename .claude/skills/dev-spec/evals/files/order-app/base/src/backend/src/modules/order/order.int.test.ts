import { describe, expect, test } from "vitest";
import { createOrder, createUser } from "../../../test/factories";
import { request } from "../../../test/request";

describe("GET /orders", () => {
  test("ログイン中のユーザーの注文だけを新しい順に返す", async () => {
    const me = await createUser();
    const other = await createUser();
    const older = await createOrder({ userId: me.id, createdAt: new Date("2026-01-01") });
    const newer = await createOrder({ userId: me.id, createdAt: new Date("2026-02-01") });
    await createOrder({ userId: other.id });

    const res = await request("/orders", { as: me });

    expect(res.status).toBe(200);
    expect((await res.json()).map((o: { id: string }) => o.id)).toEqual([newer.id, older.id]);
  });

  test("未ログインなら 401", async () => {
    const res = await request("/orders");
    expect(res.status).toBe(401);
  });
});
