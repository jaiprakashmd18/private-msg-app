import { expect, it } from "vitest";
import { asUser, asOwner, createUser, directConversation } from "./helpers";

it("keeps choices and surprises private, books a match once, and shares monthly highlights", async () => {
  const a = await createUser(), b = await createUser(), other = await createUser();
  const chat = await directConversation(a.id,b.id);
  const run = async (user:string, action="read", text="", hint="") =>
    (await asUser<{ s: { matched:boolean; mine:string|null; booked:string|null; surprises:{detail:string|null}[]; highlights:{text:string}[]; workouts:number } }>(user,
      "select public.couple_activities($1,current_date-extract(day from current_date)::int+1,$2,$3,$4,now()+interval '1 day') s",
      [chat,action,text,hint]))[0].s;
  await expect(run(a.id)).rejects.toThrow();
  await asOwner("insert into public.subscriptions(user_id,status,source) values ($1,'active','admin')",[a.id]);
  await expect(run(other.id)).rejects.toThrow();
  await run(a.id,"choose_partner");
  expect(await run(b.id,"choose_partner")).toMatchObject({chosen:true,partnerChosen:true});
  await expect(run(a.id,"protect","UTC")).rejects.toThrow(/no streak/i);
  await run(a.id,"pick","Sunset walk");
  expect((await run(b.id)).mine).toBeNull();
  await expect(run(b.id,"book")).rejects.toThrow();
  expect((await run(b.id,"pick","Sunset walk")).matched).toBe(true);
  const [first,second] = await Promise.all([run(a.id,"book"),run(b.id,"book")]);
  expect(first.booked).toBeTruthy();
  expect(first.booked).toBe(second.booked);
  await run(a.id,"surprise","Private picnic","Bring a blanket");
  expect((await run(b.id)).surprises[0]?.detail).toBeNull();
  await asOwner("update private.couple_surprises set reveal=now() where chat=$1",[chat]);
  expect((await run(b.id)).surprises[0]?.detail).toBe("Private picnic");
  await run(a.id,"highlight","Our first hike");
  expect((await run(b.id)).highlights[0]?.text).toBe("Our first hike");
  await run(a.id,"workout");
  expect((await run(a.id,"workout")).workouts).toBe(1);
});
