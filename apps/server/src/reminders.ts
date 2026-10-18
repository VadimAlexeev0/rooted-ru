import {
  sendReminders,
  unsubscribe,
  validUnsubscribe,
} from "@rooted-ru/api/study/remind";
import type { ReminderLinks } from "@rooted-ru/api/study/remind";
import { parseOrigins } from "@rooted-ru/auth";
import type { Context } from "hono";

import { ENV } from "./env.server";
import { getDb, mailer } from "./services";

// Email reminders (plan step 9): the cron's job, and the unsubscribe link
// every reminder carries. The link works signed out, from any mail client,
// and mail providers' one-click unsubscribe POSTs to the same address.

/** The web app's origin: the first https entry of the allow-list. */
export function appOrigin(origins: string): string {
  const list = parseOrigins(origins);
  return list.find((origin) => origin.startsWith("https://")) ?? list[0] ?? "";
}

function links(): ReminderLinks {
  return {
    api: ENV.BETTER_AUTH_URL.replace(/\/+$/u, ""),
    app: appOrigin(ENV.CORS_ORIGIN),
    secret: ENV.BETTER_AUTH_SECRET,
  };
}

/** This hour's reminders, or nothing when email is off. */
export async function remindJob(now: Date) {
  const send = mailer();
  return send ? await sendReminders(getDb(), send, links(), now) : null;
}

const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

function page(title: string, body: string) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${title} · Rooted Russian</title>
<style>
  body { margin: 0; background: #f4f1ea; color: #1c2a22; font: 17px/1.5 system-ui, sans-serif; }
  main { max-width: 28rem; margin: 18vh auto 0; padding: 0 1.5rem; }
  h1 { font-size: 1.6rem; line-height: 1.2; margin: 0 0 0.75rem; }
  p { margin: 0 0 1.25rem; color: #4a5a50; }
  button, a.button { display: inline-block; border: 0; border-radius: 999px; background: #1f5a42; color: #fff; font: inherit; padding: 0.7rem 1.4rem; cursor: pointer; text-decoration: none; }
  button:focus-visible, a:focus-visible { outline: 3px solid #1f5a42; outline-offset: 3px; }
  a { color: #1f5a42; }
</style>
</head>
<body><main>${body}</main></body>
</html>`;
}

async function checked(c: Context) {
  const userId = c.req.query("u") ?? "";
  const token = c.req.query("t") ?? "";
  if (!(userId && token)) {
    return null;
  }
  return (await validUnsubscribe(ENV.BETTER_AUTH_SECRET, userId, token))
    ? userId
    : null;
}

const broken = (c: Context) =>
  c.html(
    page(
      "Link not recognised",
      `<h1>This link isn't recognised</h1>
<p>It may have been cut short by your mail app. You can turn reminders off in Settings.</p>
<a class="button" href="${escape(links().app)}/settings">Open Settings</a>`
    ),
    400
  );

/** The link itself: a confirm page, so a link scanner can't unsubscribe. */
export async function unsubscribePage(c: Context) {
  if (!(await checked(c))) {
    return broken(c);
  }
  const action = `?${new URLSearchParams({
    t: c.req.query("t") ?? "",
    u: c.req.query("u") ?? "",
  })}`;
  return c.html(
    page(
      "Turn off reminders",
      `<h1>Turn off reminder emails?</h1>
<p>You'll stop getting the daily email about words that are ready for review. Your words and progress stay as they are.</p>
<form method="post" action="${escape(action)}"><button type="submit">Turn them off</button></form>`
    )
  );
}

/** The confirm button, and mail providers' one-click unsubscribe. */
export async function unsubscribeNow(c: Context) {
  const userId = await checked(c);
  if (!userId) {
    return broken(c);
  }
  await unsubscribe(getDb(), userId);
  return c.html(
    page(
      "Reminders are off",
      `<h1>Reminder emails are off</h1>
<p>You can turn them back on, or pick another time, in Settings.</p>
<a href="${escape(links().app)}/settings">Open Settings</a>`
    )
  );
}
