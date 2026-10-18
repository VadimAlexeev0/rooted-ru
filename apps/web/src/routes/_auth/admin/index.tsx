import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";

import { AdminShell } from "@/components/admin/admin-shell";
import { LoadNotice } from "@/components/load-notice";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/admin/")({
  component: Overview,
});

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-card grid gap-1 rounded-lg border p-4">
      <span className="text-muted-foreground text-sm">{label}</span>
      <span className="text-2xl font-semibold tabular-nums">
        {value.toLocaleString("en-GB")}
      </span>
    </div>
  );
}

function Overview() {
  const overview = useQuery(orpc.admin.overview.queryOptions());
  const { data } = overview;
  return (
    <AdminShell title="Overview">
      {overview.isError ? <LoadNotice compact query={overview} /> : null}
      {data ? (
        <div className="grid gap-6">
          <section className="grid gap-2">
            <h2 className="text-sm font-medium">Review queue</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Link search={{ review: "pending" }} to="/admin/words">
                <Stat label="Words pending" value={data.words.pending} />
              </Link>
              <Link
                search={{ held: true, review: "pending" }}
                to="/admin/words"
              >
                <Stat label="Held by the seed" value={data.words.held} />
              </Link>
              <Link search={{ review: "pending" }} to="/admin/sentences">
                <Stat
                  label="Sentences pending"
                  value={data.sentences.pending}
                />
              </Link>
              <Link search={{ review: "pending" }} to="/admin/roots">
                <Stat
                  label="Root links pending"
                  value={data.rootLinks.pending}
                />
              </Link>
              <Link to="/admin/reports">
                <Stat label="Open reports" value={data.openReports} />
              </Link>
            </div>
          </section>
          <section className="grid gap-2">
            <h2 className="text-sm font-medium">Live content</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Approved words" value={data.words.approved} />
              <Stat
                label="Approved sentences"
                value={data.sentences.approved}
              />
              <Stat label="Approved sets" value={data.collections.approved} />
              <Stat label="Rejected words" value={data.words.rejected} />
            </div>
          </section>
          <section className="grid gap-2">
            <h2 className="text-sm font-medium">Learners</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              <Stat label="Learners" value={data.learners.total} />
              <Stat
                label="Active this week"
                value={data.learners.activeThisWeek}
              />
              <Stat
                label="Answers this week"
                value={data.learners.answersThisWeek}
              />
            </div>
          </section>
        </div>
      ) : null}
    </AdminShell>
  );
}
