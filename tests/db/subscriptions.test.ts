import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { asOwner, asUser, createUser, directConversation, officialOwner } from "./helpers";

const myAccess = (id: string) => asUser<{ is_plus: boolean }>(id, "select is_plus from public.my_access()").then((r) => r[0]!.is_plus);
const mySub = (id: string) =>
  asUser<{ is_plus: boolean; status: string; source: string | null }>(id, "select is_plus, status, source from public.my_subscription()").then((r) => r[0]!);

let owner: Awaited<ReturnType<typeof officialOwner>>;
beforeAll(async () => { owner = await officialOwner(); });

describe("Loveline Plus entitlement", () => {
  it("nobody is Plus by default; the admin can grant and revoke it", async () => {
    const a = await createUser();
    expect(await myAccess(a.id)).toBe(false);
    expect(await mySub(a.id)).toMatchObject({ is_plus: false, status: "inactive" });

    await asUser(owner.id, "select public.admin_set_plus($1, true)", [a.id]);
    expect(await myAccess(a.id)).toBe(true);
    expect(await mySub(a.id)).toMatchObject({ is_plus: true, status: "active", source: "admin" });

    await asUser(owner.id, "select public.admin_set_plus($1, false)", [a.id]);
    expect(await myAccess(a.id)).toBe(false);
    expect(await mySub(a.id)).toMatchObject({ is_plus: false, status: "inactive" });
  });

  it("a timed grant expires", async () => {
    const a = await createUser();
    await asUser(owner.id, "select public.admin_set_plus($1, true, 30)", [a.id]);
    expect(await myAccess(a.id)).toBe(true);
    // Move the end date into the past.
    await asOwner("update private.plus_grants set expires_at = now() - interval '1 day' where user_id = $1", [a.id]);
    expect(await myAccess(a.id)).toBe(false);
  });

  it("only an admin grants; members can't grant themselves or read others", async () => {
    const a = await createUser();
    const b = await createUser();
    await expect(asUser(a.id, "select public.admin_set_plus($1, true)", [a.id])).rejects.toThrow(/Administrator privileges/i);
    await asOwner("insert into public.subscriptions (user_id, status, source) values ($1, 'active', 'stripe')", [b.id]);
    // A member reads only their own row (RLS).
    expect(await asUser(a.id, "select 1 from public.subscriptions where user_id = $1", [b.id])).toHaveLength(0);
    expect(await asUser(b.id, "select 1 from public.subscriptions where user_id = $1", [b.id])).toHaveLength(1);
  });

  it("in a chat, either partner's Plus unlocks the couple pack for both", async () => {
    const a = await createUser();
    const b = await createUser();
    const conv = await directConversation(a.id, b.id);
    expect(await asUser(a.id, "select public.conversation_is_plus($1)", [conv]).then((r) => r[0])).toMatchObject({ conversation_is_plus: false });

    await asUser(owner.id, "select public.admin_set_plus($1, true)", [b.id]);
    // Neither A nor B is blocked now — one partner paying covers the chat.
    expect((await asUser<{ conversation_is_plus: boolean }>(a.id, "select public.conversation_is_plus($1)", [conv]))[0].conversation_is_plus).toBe(true);
    expect((await asUser<{ conversation_is_plus: boolean }>(b.id, "select public.conversation_is_plus($1)", [conv]))[0].conversation_is_plus).toBe(true);

    const outsider = await createUser();
    await expect(asUser(outsider.id, "select public.conversation_is_plus($1)", [conv])).rejects.toThrow(/not a member/i);
  });

  it("a billing webhook (service role) sets and ends a subscription; clients can't call it", async () => {
    const a = await createUser();
    await asUser(null, "select public.server_apply_subscription($1, 'stripe', 'active', now() + interval '30 days', 'cus_1', 'sub_1')", [a.id], "service_role");
    expect(await myAccess(a.id)).toBe(true);
    expect(await mySub(a.id)).toMatchObject({ is_plus: true, status: "active", source: "stripe" });
    await asUser(null, "select public.server_apply_subscription($1, 'stripe', 'canceled')", [a.id], "service_role");
    expect(await myAccess(a.id)).toBe(false);
    await expect(
      asUser(a.id, "select public.server_apply_subscription($1, 'stripe', 'active')", [a.id]),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asUser(null, "select public.server_apply_subscription($1, 'paypal', 'active')", [a.id], "service_role"),
    ).rejects.toThrow(/Invalid subscription source/i);
  });

  it("a free grant and a paid subscription can end independently", async () => {
    const member = await createUser();
    const grant = (on: boolean) => asUser(owner.id, "select public.admin_set_plus($1, $2)", [member.id, on]);
    const paid = (status: string) => asUser(null,
      "select public.server_apply_subscription($1, 'stripe', $2)", [member.id, status], "service_role");

    await grant(true);
    await paid("active");
    expect(await mySub(member.id)).toMatchObject({ is_plus: true, source: "stripe" });
    const grants = await asUser(owner.id, "select public.admin_list_plus_grants()");
    expect(grants).toContainEqual({ admin_list_plus_grants: member.id });
    await expect(asUser(member.id, "select public.admin_list_plus_grants()")).rejects.toThrow(/Administrator privileges/i);

    await paid("canceled");
    expect(await mySub(member.id)).toMatchObject({ is_plus: true, source: "admin" });
    await paid("active");
    await grant(false);
    expect(await mySub(member.id)).toMatchObject({ is_plus: true, source: "stripe" });
  });

  it("a Razorpay (one-time) payment unlocks Plus for life — no end date", async () => {
    const a = await createUser();
    await asUser(null, "select public.server_apply_subscription($1, 'razorpay', 'active', null, null, 'order_1')", [a.id], "service_role");
    expect(await myAccess(a.id)).toBe(true);
    expect(await mySub(a.id)).toMatchObject({ is_plus: true, status: "active", source: "razorpay" });
    // Lifetime: no current_period_end, so it never expires.
    const row = await asOwner<{ current_period_end: string | null }>(
      "select current_period_end from public.subscriptions where user_id = $1",
      [a.id],
    );
    expect(row[0]!.current_period_end).toBeNull();
  });
});

it("rejects free grants and gift creation from another administrator", async () => {
  const admin = await createUser({ role: "admin" });
  const member = await createUser();
  await expect(asUser(admin.id, "select public.admin_set_plus($1, true)", [member.id])).rejects.toThrow(/Loveline owner/);
  await expect(asUser(admin.id, "select public.admin_create_plus_gift(30, 7)")).rejects.toThrow(/Loveline owner/);
  expect(await myAccess(member.id)).toBe(false);
  const [gift] = await asUser<{ code: string }>(owner.id, "select public.admin_create_plus_gift(30, 7) as code");
  expect(gift.code).toMatch(/^[a-f0-9]{32}$/);
});

it("reserves a single Razorpay checkout and preserves paid lifetime access", async () => {
  const member = await createUser();
  const attempt = randomUUID();
  const reserve = "select * from public.reserve_razorpay_monthly($1,$2)";
  const reserved = await asUser<{ attempt: string }>(null, reserve, [member.id, attempt], "service_role");
  expect(reserved[0]?.attempt).toBe(attempt);
  const repeat = await asUser<{ attempt: string }>(null, reserve, [member.id, randomUUID()], "service_role");
  expect(repeat[0]?.attempt).toBe(attempt);

  const apply = "select public.apply_razorpay_monthly('sub_fixture',$1,$2,'active',now()+interval '1 month',false,false)";
  await asUser(null, apply, [member.id, attempt], "service_role");
  expect(await myAccess(member.id)).toBe(true);
  await asUser(null, "select public.server_apply_subscription($1,'razorpay','active',null,null,'order_lifetime')", [member.id], "service_role");
  await asUser(null, apply, [member.id, attempt], "service_role");
  expect(await asOwner("select external_sub,current_period_end from public.subscriptions where user_id=$1", [member.id]))
    .toEqual([{ external_sub: "order_lifetime", current_period_end: null }]);
});

it("enforces a per-account monthly reply coach quota in the database", async () => {
  const member = await createUser();
  const generate = "select public.use_reply_coach() as remaining";
  await expect(asUser(member.id, generate)).rejects.toThrow(/active Loveline Plus/);
  await asUser(owner.id, "select public.admin_set_plus($1, true)", [member.id]);
  expect(await asUser(member.id, generate)).toEqual([{ remaining: 49 }]);
  await asOwner("update private.reply_coach_usage set requests = 50 where user_id = $1", [member.id]);
  await expect(asUser(member.id, generate)).rejects.toThrow(/monthly reply coach limit/);
  await asOwner("update private.reply_coach_usage set month_start = month_start - 1 where user_id = $1", [member.id]);
  expect(await asUser(member.id, generate)).toEqual([{ remaining: 49 }]);
});
