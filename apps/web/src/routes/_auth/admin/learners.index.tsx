import { Button } from "@rooted-ru/ui/components/button";
import { Input } from "@rooted-ru/ui/components/input";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";

import { AdminShell } from "@/components/admin/admin-shell";
import { Pager, tableClass, tdClass, thClass } from "@/components/admin/bits";
import { orpc } from "@/utils/orpc";

const PAGE_SIZE = 50;

export const Route = createFileRoute("/_auth/admin/learners/")({
  component: Learners,
  validateSearch: z.object({
    page: z.number().int().min(0).optional(),
    query: z.string().optional(),
  }),
});

const DATE = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

function Learners() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [query, setQuery] = useState(search.query ?? "");
  const page = search.page ?? 0;
  const { data } = useQuery({
    ...orpc.admin.learners.list.queryOptions({
      input: { page, pageSize: PAGE_SIZE, query: search.query },
    }),
    placeholderData: keepPreviousData,
  });

  return (
    <AdminShell title="Learners">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void navigate({ search: { query: query.trim() || undefined } });
        }}
      >
        <Input
          aria-label="Search learners"
          className="h-9 w-64"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Name or email"
          value={query}
        />
        <Button size="sm" type="submit" variant="outline">
          Search
        </Button>
      </form>
      <div className="bg-card overflow-x-auto rounded-lg border">
        <table className={tableClass}>
          <thead className="border-b">
            <tr>
              <th className={thClass}>Learner</th>
              <th className={thClass}>Joined</th>
              <th className={thClass}>Last active</th>
              <th className={thClass}>Words</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {(data?.items ?? []).map((learner) => (
              <tr className="hover:bg-muted/50" key={learner.id}>
                <td className={tdClass}>
                  <Link
                    className="font-medium hover:underline"
                    params={{ userId: learner.id }}
                    to="/admin/learners/$userId"
                  >
                    {learner.isAnonymous
                      ? "Guest"
                      : learner.name || learner.email}
                  </Link>
                  <span className="text-muted-foreground ml-2 text-xs">
                    {learner.isAnonymous ? "no account" : learner.email}
                    {learner.role === "admin" ? " · admin" : ""}
                    {learner.banned ? " · banned" : ""}
                  </span>
                </td>
                <td className={`${tdClass} text-muted-foreground`}>
                  {DATE.format(learner.createdAt)}
                </td>
                <td className={`${tdClass} text-muted-foreground`}>
                  {learner.lastActive
                    ? DATE.format(learner.lastActive)
                    : "Never"}
                </td>
                <td className={`${tdClass} tabular-nums`}>
                  {learner.wordsStudied}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data ? (
        <Pager
          onPage={(next) =>
            navigate({ search: (prev) => ({ ...prev, page: next }) })
          }
          page={page}
          pageSize={PAGE_SIZE}
          total={data.total}
        />
      ) : null}
    </AdminShell>
  );
}
