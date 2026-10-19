import { Button } from "@rooted-ru/ui/components/button";
import { Input } from "@rooted-ru/ui/components/input";
import { Label } from "@rooted-ru/ui/components/label";
import { useState } from "react";
import type { FormEvent } from "react";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";

/**
 * The second sign-in step for accounts with two-factor sign-in on (admins):
 * a code from the authenticator app, or one of the backup codes.
 */
export function TwoFactorStep({
  onBack,
  onSignedIn,
}: {
  onBack: () => void;
  onSignedIn: () => void;
}) {
  const [backup, setBackup] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const { error } = backup
      ? await authClient.twoFactor.verifyBackupCode({ code })
      : await authClient.twoFactor.verifyTotp({ code });
    setBusy(false);
    if (error) {
      toast.error(error.message ?? "That code didn’t match.");
      return;
    }
    onSignedIn();
  }

  return (
    <div className="w-full">
      <h1 className="font-headword mb-2 text-3xl font-medium">
        Two-factor sign-in
      </h1>
      <p className="text-muted-foreground mb-6">
        {backup
          ? "Enter one of the backup codes you saved when you set it up."
          : "Enter the six-digit code from your authenticator app."}
      </p>
      <form className="space-y-4" onSubmit={submit}>
        <div className="space-y-2">
          <Label htmlFor="two-factor-code">
            {backup ? "Backup code" : "Code"}
          </Label>
          <Input
            autoComplete="one-time-code"
            autoFocus
            className="font-mono tracking-widest"
            id="two-factor-code"
            inputMode={backup ? "text" : "numeric"}
            onChange={(event) => setCode(event.target.value.trim())}
            required
            value={code}
          />
        </div>
        <Button
          className="w-full"
          disabled={busy || code.length === 0}
          size="lg"
          type="submit"
        >
          {busy ? "Checking…" : "Sign in"}
        </Button>
      </form>
      <div className="mt-4 flex flex-wrap justify-between gap-2">
        <Button
          className="text-primary h-auto px-0 py-2"
          onClick={() => {
            setBackup(!backup);
            setCode("");
          }}
          variant="link"
        >
          {backup ? "Use your authenticator app" : "Use a backup code"}
        </Button>
        <Button
          className="text-primary h-auto px-0 py-2"
          onClick={onBack}
          variant="link"
        >
          Back
        </Button>
      </div>
    </div>
  );
}
