import { Button } from "@rooted-ru/ui/components/button";
import { Input } from "@rooted-ru/ui/components/input";
import { Label } from "@rooted-ru/ui/components/label";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import type { FormEvent } from "react";
import { toast } from "sonner";
import { renderSVG } from "uqr";

import { authClient } from "@/lib/auth-client";

import { AdminShell } from "./admin-shell";

interface Enrolment {
  backupCodes: string[];
  totpURI: string;
}

/** The secret in an otpauth:// URI, spaced for typing into an app. */
function setupKey(totpURI: string): string {
  const secret = new URL(totpURI).searchParams.get("secret") ?? "";
  return secret.match(/.{1,4}/gu)?.join(" ") ?? secret;
}

/**
 * Shown instead of admin until two-factor sign-in is on: the server
 * refuses every admin procedure without it (packages/api).
 */
export function TwoFactorSetup() {
  const router = useRouter();
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function start(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const { data, error } = await authClient.twoFactor.enable({
      method: "totp",
      password,
    });
    setBusy(false);
    // Turning two-factor on needs a session from the last day: an older
    // one signs in again, then comes back here.
    if (error?.code === "SESSION_NOT_FRESH") {
      toast.info("For safety, sign in again to turn on two-factor.");
      await authClient.signOut().catch(() => null);
      await router.navigate({
        search: { mode: "signin", redirect: "/admin" },
        to: "/login",
      });
      return;
    }
    if (error || data?.method !== "totp") {
      toast.error(error?.message ?? "Couldn’t start two-factor set-up.");
      return;
    }
    setPassword("");
    setEnrolment({ backupCodes: data.backupCodes, totpURI: data.totpURI });
  }

  async function confirm(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const { error } = await authClient.twoFactor.verifyTotp({ code });
    setBusy(false);
    if (error) {
      toast.error(error.message ?? "That code didn’t match.");
      return;
    }
    toast.success("Two-factor sign-in is on");
    await router.invalidate();
  }

  return (
    <AdminShell title="Turn on two-factor sign-in">
      <div className="grid max-w-xl gap-6">
        <p className="text-muted-foreground">
          Admin can change content every learner sees, so it needs a code from
          an authenticator app at sign-in, as well as your password.
        </p>
        {enrolment ? (
          <form className="grid gap-6" onSubmit={confirm}>
            <section className="grid gap-3">
              <h2 className="font-medium">1. Add Rooted Russian to your app</h2>
              <p className="text-muted-foreground text-sm">
                Scan this with an authenticator app such as 1Password, Google
                Authenticator or Authy.
              </p>
              <img
                alt="QR code for your authenticator app"
                className="size-48 rounded-md border bg-white p-2"
                src={`data:image/svg+xml;utf8,${encodeURIComponent(
                  renderSVG(enrolment.totpURI, { border: 1 })
                )}`}
              />
              <div className="grid gap-1 text-sm">
                <span>Or enter this key by hand:</span>
                <code className="bg-muted justify-self-start rounded px-2 py-1 font-mono text-xs select-all">
                  {setupKey(enrolment.totpURI)}
                </code>
              </div>
            </section>
            <section className="grid gap-3">
              <h2 className="font-medium">2. Keep your backup codes</h2>
              <p className="text-muted-foreground text-sm">
                Each one signs you in once if you lose your phone. They won’t be
                shown again.
              </p>
              <ul className="bg-muted grid grid-cols-2 gap-x-6 gap-y-1 rounded-md p-3 font-mono text-sm select-all sm:grid-cols-3">
                {enrolment.backupCodes.map((backupCode) => (
                  <li key={backupCode}>{backupCode}</li>
                ))}
              </ul>
              <Button
                className="justify-self-start"
                onClick={async () => {
                  await navigator.clipboard.writeText(
                    enrolment.backupCodes.join("\n")
                  );
                  toast.success("Backup codes copied");
                }}
                type="button"
                variant="outline"
              >
                Copy backup codes
              </Button>
            </section>
            <section className="grid gap-2">
              <h2 className="font-medium">3. Enter the code from your app</h2>
              <Label htmlFor="totp-code">Six-digit code</Label>
              <Input
                autoComplete="one-time-code"
                className="max-w-40 font-mono tracking-widest"
                id="totp-code"
                inputMode="numeric"
                maxLength={6}
                onChange={(event) => setCode(event.target.value.trim())}
                pattern="[0-9]{6}"
                required
                value={code}
              />
              <Button
                className="justify-self-start"
                disabled={busy || code.length !== 6}
                type="submit"
              >
                {busy ? "Checking…" : "Turn on"}
              </Button>
            </section>
          </form>
        ) : (
          <form className="grid gap-3" onSubmit={start}>
            <Label htmlFor="admin-password">Your password</Label>
            <Input
              autoComplete="current-password"
              className="max-w-sm"
              id="admin-password"
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
            <Button
              className="justify-self-start"
              disabled={busy || password.length === 0}
              type="submit"
            >
              {busy ? "Starting…" : "Set up"}
            </Button>
          </form>
        )}
      </div>
    </AdminShell>
  );
}
