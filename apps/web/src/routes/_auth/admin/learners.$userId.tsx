import { Button } from "@rooted-ru/ui/components/button";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import { tableClass, tdClass, thClass } from "@/components/admin/bits";
import { LoadNotice } from "@/components/load-notice";
import { STAGE_LABELS, StageDot } from "@/components/stage-dot";
import type { Stage } from "@/components/stage-dot";
import { authClient } from "@/lib/auth-client";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/admin/learners/$userId")({
  component: Learner,
});

const DATE = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });
const STAGES = Object.keys(STAGE_LABELS) as Stage[];

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="bg-card grid gap-1 rounded-lg border p-4">
      <span className="text-muted-foreground text-sm">{label}</span>
      <span className="text-xl font-semibold tabular-nums">{value}</span>
    </div>
  );
}

// oxlint-disable-next-line no-alert -- a plain confirm suits the admin
const confirmed = (question: string) => window.confirm(question);

/** Grants open-ended Premium, or ends an earlier grant. */
function PremiumAction({
  name,
  userId,
  granted,
}: {
  name: string;
  userId: string;
  granted: boolean;
}) {
  const queryClient = useQueryClient();
  const options = {
    onError: (error: Error) => {
      toast.error(error.message);
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: orpc.admin.key() }),
  };
  const grant = useMutation(
    orpc.admin.learners.grantPremium.mutationOptions(options)
  );
  const revoke = useMutation(
    orpc.admin.learners.revokePremium.mutationOptions(options)
  );
  const pending = grant.isPending || revoke.isPending;
  return (
    <Button
      disabled={pending}
      onClick={() => {
        if (!granted) {
          grant.mutate({ userId });
        } else if (
          confirmed(
            `End ${name}'s Premium now? Paid subscriptions aren't affected.`
          )
        ) {
          revoke.mutate({ userId });
        }
      }}
      size="sm"
      variant="outline"
    >
      {granted ? "Revoke Premium" : "Grant Premium"}
    </Button>
  );
}

/** Role and ban go through Better Auth's admin plugin, which checks the role. */
function Actions({
  user,
  premiumGranted,
}: {
  user: {
    id: string;
    name: string;
    email: string;
    role: string | null;
    banned: boolean | null;
  };
  premiumGranted: boolean;
}) {
  const queryClient = useQueryClient();
  const run = useMutation({
    mutationFn: async (action: "admin" | "user" | "ban" | "unban") => {
      const target = { userId: user.id };
      let result: { error: { message?: string } | null };
      if (action === "ban") {
        result = await authClient.admin.banUser(target);
      } else if (action === "unban") {
        result = await authClient.admin.unbanUser(target);
      } else {
        result = await authClient.admin.setRole({ ...target, role: action });
      }
      if (result.error) {
        throw new Error(result.error.message ?? "Failed");
      }
    },
    onError: (error) => {
      toast.error(error.message);
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: orpc.admin.key() }),
  });
  const name = user.name || user.email;
  const ask = (action: "admin" | "user" | "ban" | "unban") => {
    const question = {
      admin: `Make ${name} an admin? They'll be able to edit content and manage learners.`,
      ban: `Ban ${name}? They're signed out everywhere and can't sign in again until unbanned.`,
      unban: null,
      user: `Remove ${name}'s admin access?`,
    }[action];
    if (question === null || confirmed(question)) {
      run.mutate(action);
    }
  };
  return (
    <>
      <PremiumAction granted={premiumGranted} name={name} userId={user.id} />
      <Button
        disabled={run.isPending}
        onClick={() => ask(user.role === "admin" ? "user" : "admin")}
        size="sm"
        variant="outline"
      >
        {user.role === "admin" ? "Remove admin" : "Make admin"}
      </Button>
      <Button
        disabled={run.isPending}
        onClick={() => ask(user.banned ? "unban" : "ban")}
        size="sm"
        variant={user.banned ? "outline" : "destructive"}
      >
        {user.banned ? "Unban" : "Ban"}
      </Button>
    </>
  );
}

function Learner() {
  const { userId } = Route.useParams();
  const learner = useQuery(
    orpc.admin.learners.get.queryOptions({ input: { userId } })
  );
  const { data } = learner;
  if (!data) {
    return (
      <AdminShell title="Learner">
        {learner.isError ? <LoadNotice compact query={learner} /> : null}
      </AdminShell>
    );
  }
  const { user } = data;
  const { recall } = data.last30Days;
  return (
    <AdminShell
      actions={
        <Actions premiumGranted={data.premium.source === "admin"} user={user} />
      }
      title={
        <span className="grid">
          {user.name || user.email}
          <span className="text-muted-foreground text-sm font-normal">
            {user.email} · joined {DATE.format(user.createdAt)}
            {user.role === "admin" ? " · admin" : ""}
            {data.premium.premium ? ` · premium (${data.premium.source})` : ""}
            {user.banned ? " · banned" : ""}
          </span>
        </span>
      }
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Words studied" value={data.wordsStudied} />
        <Stat label="Due now" value={data.due} />
        <Stat label="Answers, last 30 days" value={data.last30Days.answers} />
        <Stat
          label="Recall, last 30 days"
          value={recall === null ? "–" : `${Math.round(recall * 100)}%`}
        />
      </div>
      <section className="bg-card flex flex-wrap gap-5 rounded-lg border p-4">
        {STAGES.filter((stage) => stage !== "new").map((stage) => (
          <span className="flex items-center gap-2" key={stage}>
            <StageDot stage={stage} />
            <span className="tabular-nums">{data.stages[stage]}</span>
          </span>
        ))}
      </section>
      {data.profile ? (
        <p className="text-muted-foreground text-sm">
          Session length {data.profile.sessionLength} · daily goal{" "}
          {data.profile.dailyGoal} · target recall{" "}
          {Math.round(data.profile.targetRecall * 100)}% ·{" "}
          {data.profile.timeZone}
        </p>
      ) : null}
      <section className="bg-card overflow-x-auto rounded-lg border">
        <table className={tableClass}>
          <caption className="px-3 pt-3 text-left text-sm font-medium">
            Recent sessions
          </caption>
          <thead className="border-b">
            <tr>
              <th className={thClass}>Day</th>
              <th className={thClass}>Status</th>
              <th className={thClass}>Length</th>
              <th className={thClass}>Answers</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {data.sessions.map((session) => (
              <tr key={session.id}>
                <td className={tdClass}>{session.localDate}</td>
                <td className={tdClass}>{session.status}</td>
                <td className={tdClass}>{session.length}</td>
                <td className={`${tdClass} tabular-nums`}>
                  {session.answered} / {session.plannedCards}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </AdminShell>
  );
}
