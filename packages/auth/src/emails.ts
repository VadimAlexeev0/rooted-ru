// The emails Rooted Russian sends: password reset and email verification
// (asked for by Better Auth), and the opt-in daily reminder. Plain text and
// HTML for each, since some clients only show one and spam filters score a
// message with both better.

export interface Email {
  subject: string;
  text: string;
  html: string;
  /** Extra headers, such as List-Unsubscribe on the reminder. */
  headers?: Record<string, string>;
}

export interface OutgoingEmail extends Email {
  to: string;
}

/** Sends one email. The server wires this to Cloudflare Email Sending. */
export type SendEmail = (email: OutgoingEmail) => Promise<void>;

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

function layout(
  heading: string,
  body: string,
  action: string,
  url: string,
  footer = ""
) {
  const link = escapeHtml(url);
  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f2f4ef;font-family:-apple-system,'Segoe UI',Roboto,sans-serif;color:#1c211d">
    <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px">
      <p style="margin:0 0 24px;font-size:14px;color:#5e655b">Rooted Russian</p>
      <h1 style="margin:0 0 16px;font-size:22px;font-weight:600">${escapeHtml(heading)}</h1>
      <p style="margin:0 0 24px;font-size:16px;line-height:1.5">${escapeHtml(body)}</p>
      <p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;background:#1f5a42;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-size:16px">${escapeHtml(action)}</a></p>
      <p style="margin:0;font-size:13px;line-height:1.5;color:#5e655b">Or paste this link into your browser:<br><a href="${link}" style="color:#1f5a42;word-break:break-all">${link}</a></p>
    </div>${footer}
  </body>
</html>`;
}

export function resetPasswordEmail(url: string): Email {
  const body =
    "Someone asked to reset the password for your Rooted Russian account. The link works for one hour. If it wasn't you, ignore this email and your password stays the same.";
  return {
    html: layout("Reset your password", body, "Choose a new password", url),
    subject: "Reset your Rooted Russian password",
    text: `${body}\n\nChoose a new password: ${url}\n`,
  };
}

export function verifyEmail(url: string): Email {
  const body =
    "Confirm this is your email address, so you can reset your password if you ever forget it.";
  return {
    html: layout("Confirm your email", body, "Confirm email", url),
    subject: "Confirm your email for Rooted Russian",
    text: `${body}\n\nConfirm email: ${url}\n`,
  };
}

/**
 * The daily reminder (opt-in): how many words are due, a button to the
 * round, and a one-click way out (List-Unsubscribe, RFC 8058, as well as a
 * link) so mail clients can offer it too.
 */
export function reminderEmail({
  due,
  name,
  settingsUrl,
  todayUrl,
  unsubscribeUrl,
}: {
  due: number;
  name: string | null;
  todayUrl: string;
  settingsUrl: string;
  unsubscribeUrl: string;
}): Email {
  const words = due === 1 ? "1 word is" : `${due} words are`;
  const heading = name ? `${name}, your round is ready` : "Your round is ready";
  const body = `${words} due today. A few minutes now keeps them rooted.`;
  const off = escapeHtml(unsubscribeUrl);
  const settings = escapeHtml(settingsUrl);
  const footer = `
    <p style="max-width:480px;margin:16px auto 0;font-size:12px;line-height:1.5;color:#5e655b;text-align:center">You get this because you turned on email reminders. <a href="${settings}" style="color:#5e655b">Change the time</a> or <a href="${off}" style="color:#5e655b">turn them off</a>.</p>`;
  return {
    headers: {
      "List-Unsubscribe": `<${unsubscribeUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
    html: layout(heading, body, "Start my round", todayUrl, footer),
    subject:
      due === 1
        ? "1 word is ready for review"
        : `${due} words are ready for review`,
    text: `${heading}\n\n${body}\n\nStart my round: ${todayUrl}\n\nYou get this because you turned on email reminders. Change the time: ${settingsUrl}\nTurn them off: ${unsubscribeUrl}\n`,
  };
}
