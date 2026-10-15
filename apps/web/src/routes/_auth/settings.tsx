import { roughRank } from "@rooted-ru/client/progress/charts";
import { Button } from "@rooted-ru/ui/components/button";
import { Input } from "@rooted-ru/ui/components/input";
import { Label } from "@rooted-ru/ui/components/label";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { Devices } from "@/components/devices";
import { OptionGroup } from "@/components/option-group";
import { PalettePicker } from "@/components/palette-picker";
import { analytics } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { currentPalette, setPalette as savePalette } from "@/lib/palette";
import type { Palette } from "@/lib/palette";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/settings")({
  component: SettingsPage,
  head: () => ({ meta: [{ title: "Settings · Rooted Russian" }] }),
});

const APPEARANCE = [
  { label: "System", value: "system" },
  { label: "Light", value: "light" },
  { label: "Dark", value: "dark" },
] as const;

const LENGTHS = [
  { label: "Short · 10", value: "short" },
  { label: "Standard · 20", value: "standard" },
  { label: "Long · 40", value: "long" },
] as const;

const GOALS = [
  { label: "1 round", value: "1" },
  { label: "2", value: "2" },
  { label: "3", value: "3" },
] as const;

const RECALL = [
  { label: "80%", value: "0.8" },
  { label: "85%", value: "0.85" },
  { label: "90%", value: "0.9" },
  { label: "95%", value: "0.95" },
] as const;

function Section({ children, title }: { title: string; children: ReactNode }) {
  return (
    <section className="bg-card grid gap-5 rounded-lg border p-5">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Account() {
  const navigate = useNavigate();
  const { data: session } = authClient.useSession();
  if (!session) {
    return null;
  }
  if (session.user.isAnonymous) {
    return (
      <Section title="Account">
        <p className="text-muted-foreground">
          You’re studying without an account. Your progress lives on this
          device’s sign-in until you save it.
        </p>
        <Button
          className="justify-self-start"
          nativeButton={false}
          render={<Link search={{ mode: "signup" }} to="/login" />}
        >
          Save your progress
        </Button>
      </Section>
    );
  }
  return (
    <>
      <Section title="Account">
        <p>
          Signed in as <span className="font-medium">{session.user.email}</span>
        </p>
        <Button
          className="justify-self-start"
          onClick={async () => {
            await authClient.signOut();
            analytics().reset();
            await navigate({ to: "/" });
          }}
          variant="outline"
        >
          Sign out
        </Button>
      </Section>
      <Section title="Devices">
        <p className="text-muted-foreground">
          Everywhere you’re signed in to this account.
        </p>
        <Devices />
      </Section>
    </>
  );
}

/** Typing DELETE confirms; learning data is deleted too (§7.8). */
function DeleteAccount() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const dialog = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(false);
  const remove = useMutation(
    orpc.profile.deleteAccount.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: async () => {
        await authClient.signOut().catch(() => null);
        analytics().reset();
        queryClient.clear();
        await navigate({ replace: true, to: "/" });
      },
    })
  );
  useEffect(() => {
    if (open) {
      dialog.current?.showModal();
    }
  }, [open]);
  const close = () => {
    dialog.current?.close();
    setOpen(false);
    setTyped("");
  };
  return (
    <Section title="Delete account">
      <p className="text-muted-foreground">
        Deletes your account and everything you’ve learned here: words, reviews
        and streaks. This can’t be undone.
      </p>
      <Button
        className="justify-self-start"
        onClick={() => setOpen(true)}
        variant="destructive"
      >
        Delete account
      </Button>
      {open ? (
        <dialog
          aria-labelledby="delete-title"
          className="bg-card text-foreground shadow-raised backdrop:bg-background/80 m-auto grid w-[calc(100%-2rem)] max-w-sm gap-4 rounded-xl border p-6 backdrop:backdrop-blur-sm"
          onCancel={close}
          ref={dialog}
        >
          <h2 className="text-xl font-semibold" id="delete-title">
            Delete your account?
          </h2>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (typed === "DELETE") {
                remove.mutate({ confirm: "DELETE" });
              }
            }}
          >
            <div className="grid gap-2">
              <Label htmlFor="confirm-delete">Type DELETE to confirm</Label>
              <Input
                autoCapitalize="characters"
                autoComplete="off"
                id="confirm-delete"
                onChange={(event) => setTyped(event.target.value)}
                value={typed}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Button onClick={close} type="button" variant="outline">
                Keep it
              </Button>
              <Button
                disabled={typed !== "DELETE" || remove.isPending}
                type="submit"
                variant="destructive"
              >
                Delete
              </Button>
            </div>
          </form>
        </dialog>
      ) : null}
    </Section>
  );
}

function SettingsPage() {
  const queryClient = useQueryClient();
  const { setTheme, theme } = useTheme();
  const [palette, setPalette] = useState<Palette>(currentPalette);
  const { data: profile } = useQuery(orpc.profile.get.queryOptions());
  const onSuccess = (next: NonNullable<typeof profile>) => {
    queryClient.setQueryData(orpc.profile.get.queryKey(), next);
    void queryClient.invalidateQueries({ queryKey: orpc.study.key() });
    void queryClient.invalidateQueries({ queryKey: orpc.progress.key() });
  };
  const update = useMutation(
    orpc.profile.update.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess,
    })
  );
  const reset = useMutation(
    orpc.profile.resetLevel.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: (next) => {
        onSuccess(next);
        toast.success("Level estimate reset");
      },
    })
  );

  return (
    <AppShell>
      <div className="grid gap-6 pt-4">
        <h1 className="text-[22px]/7 font-semibold">Settings</h1>
        <Account />
        <Section title="Appearance">
          <PalettePicker
            onChange={(next) => {
              setPalette(next);
              savePalette(next);
            }}
            value={palette}
          />
          <OptionGroup
            layout="segmented"
            legend="Mode"
            onChange={setTheme}
            options={APPEARANCE}
            value={
              (theme as "system" | "light" | "dark" | undefined) ?? "system"
            }
          />
        </Section>
        {profile ? (
          <Section title="Study">
            <OptionGroup
              layout="segmented"
              legend="Round length"
              onChange={(sessionLength) => update.mutate({ sessionLength })}
              options={LENGTHS}
              value={profile.sessionLength}
            />
            <OptionGroup
              layout="segmented"
              legend="Daily goal"
              onChange={(goal) => update.mutate({ dailyGoal: Number(goal) })}
              options={GOALS}
              value={String(profile.dailyGoal) as "1" | "2" | "3"}
            />
            <div className="grid gap-1">
              <OptionGroup
                layout="segmented"
                legend="Target recall"
                onChange={(value) =>
                  update.mutate({ targetRecall: Number(value) })
                }
                options={RECALL}
                value={
                  String(profile.targetRecall) as
                    | "0.8"
                    | "0.85"
                    | "0.9"
                    | "0.95"
                }
              />
              <p className="text-muted-foreground text-sm">
                Higher means more reviews and fewer forgotten words.
              </p>
            </div>
          </Section>
        ) : (
          <Skeleton className="h-56 w-full" />
        )}
        {profile ? (
          <Section title="Level">
            <p className="text-muted-foreground">
              {profile.level
                ? `You know roughly the top ${roughRank(profile.level.frontier)} words. Resetting starts the estimate again from your answers.`
                : "Your level shows up after a round or two of new words."}
            </p>
            {profile.level ? (
              <Button
                className="justify-self-start"
                disabled={reset.isPending}
                onClick={() => reset.mutate({})}
                variant="outline"
              >
                Reset level estimate
              </Button>
            ) : null}
          </Section>
        ) : null}
        <Section title="Alphabet">
          <p className="text-muted-foreground">
            All 33 letters in six short lessons, with a word for each.
          </p>
          <Button
            className="justify-self-start"
            nativeButton={false}
            render={<Link to="/alphabet" />}
            variant="outline"
          >
            Open the alphabet
          </Button>
        </Section>
        <DeleteAccount />
      </div>
    </AppShell>
  );
}
