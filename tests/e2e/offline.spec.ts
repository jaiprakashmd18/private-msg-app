import { expect, test } from "@playwright/test";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import ts from "typescript";

test("cold offline chat navigation restores saved text and isolates sessions", async ({ browser }) => {
  const writer = ts.transpileModule(readFileSync("src/lib/offline-chats.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const server = createServer((req, res) => {
    const path = req.url;
    if (path === "/sw.js" || path === "/offline.html" || path === "/offline-outbox.js") {
      res.setHeader("Content-Type", path.endsWith(".js") ? "text/javascript" : "text/html");
      res.end(readFileSync("public" + path));
    } else if (path === "/writer.js") {
      res.setHeader("Content-Type", "text/javascript");
      res.end(writer);
    } else {
      res.setHeader("Content-Type", "text/html");
      res.end(`<script type="module">
        import {saveOfflineChat} from "/writer.js";
        document.cookie = "offline_session=test.login;path=/";
        const text = {conversation_id:"abc",body:"Meet at seven",created_at:new Date().toISOString()};
        saveOfflineChat("test","abc","Alex",[text,{...text,body:"Deleted",deleted_at:"now"},
          {...text,body:"View once",attachments:[{view_once:true}]}],()=>"You",true);
        const {flush} = await import("/offline-outbox.js");
        const deliver = async row => {
          const receipts = JSON.parse(localStorage.receipts || "{}");
          receipts[row.id] = row.body;
          localStorage.receipts = JSON.stringify(receipts);
          if (!localStorage.interrupted) { localStorage.interrupted="1"; throw Error("response lost"); }
        };
        await flush("test",deliver); await flush("test",deliver);
        await navigator.serviceWorker.register("/sw.js");
        await navigator.serviceWorker.ready;
        document.title="ready";
      </script>`);
    }
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const context = await browser.newContext();
  try {
    const online = await context.newPage();
    await online.goto(origin);
    await expect(online).toHaveTitle("ready");
    await online.close();
    await context.setOffline(true);
    const page = await context.newPage();
    await page.goto(origin + "/chat");
    await page.getByRole("button", { name: "Alex" }).click();
    await expect(page.getByText("Meet at seven", { exact: false })).toBeVisible();
    await expect(page.locator("article")).toHaveCount(1);
    await expect(page).toHaveURL(origin + "/chat/abc");
    await page.reload();
    await expect(page.getByText("Meet at seven", { exact: false })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Alex" })).toBeVisible();
    for (const text of ["One","Two","Discard"]) {
      await page.getByRole("textbox", { name: "Offline message" }).fill(text);
      await page.getByRole("button", {name:"Queue message"}).click();
    }
    await page.getByRole("button", {name:"Cancel", exact:true}).last().click();
    await expect(page.getByText("Discard · Waiting for internet")).toHaveCount(0);
    page.once("dialog", dialog => dialog.accept("Two edited"));
    await page.getByRole("button", {name:"Edit",exact:true}).last().click();
    await expect(page.getByText("Two edited · Waiting for internet")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Two edited · Waiting for internet")).toBeVisible();
    await page.close();
    const reopened = await context.newPage();
    await reopened.goto(origin+"/chat/abc");
    await expect(reopened.getByText("One · Waiting for internet")).toBeVisible();
    await context.setOffline(false);
    await expect(reopened).toHaveTitle("ready");
    expect(await reopened.evaluate(() => Object.values(JSON.parse(localStorage.receipts)))).toEqual(["One","Two edited"]);
    expect(await reopened.evaluate(() => Object.keys(localStorage).filter(k=>k.startsWith("loveline:outbox:")))).toHaveLength(0);
    await context.setOffline(true);
    const locked = await context.newPage();
    await locked.goto(origin+"/chat/abc");
    await context.addCookies([{ name: "app_lock", value: "1", url: origin }]);
    await locked.reload();
    await expect(locked.locator("article")).toHaveCount(0);
    await context.clearCookies();
    await context.addCookies([{ name: "offline_session", value: "other.login", url: origin }]);
    await locked.reload();
    await expect(locked.getByText("Alex")).toHaveCount(0);
  } finally {
    await context.close();
    server.close();
  }
});
