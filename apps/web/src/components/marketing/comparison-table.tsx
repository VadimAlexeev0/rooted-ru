import { cn } from "@rooted-ru/ui/lib/utils";

import { OURS, ROW_LABELS, ROW_ORDER } from "@/content/comparisons";
import type { Comparison } from "@/content/comparisons";
import { formatDate } from "@/lib/format-date";

function Cell({ better, value }: { better: boolean; value: string }) {
  return (
    <td
      className={cn(
        "border-border border-t px-3 py-3 align-top",
        better && "font-medium"
      )}
    >
      {better ? (
        <span
          aria-hidden
          className="bg-primary mr-2 inline-block size-2 rounded-full align-middle"
        />
      ) : null}
      {value}
      {better ? <span className="sr-only"> (stronger here)</span> : null}
    </td>
  );
}

/** Rooted Russian against one other app, row by row. */
export function ComparisonTable({ comparison }: { comparison: Comparison }) {
  const rows = ROW_ORDER.filter((key) => comparison.rows[key]);
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className="w-full min-w-[34rem] border-collapse text-left text-[15px]/[22px]">
        <caption className="text-muted-foreground pb-3 text-left text-sm">
          A dot marks the stronger side, where one clearly is. Facts about{" "}
          {comparison.name} checked on {formatDate(comparison.checked)}; sources
          below.
        </caption>
        <thead>
          <tr>
            <th className="w-[24%] px-3 py-2 font-semibold" scope="col">
              <span className="sr-only">Feature</span>
            </th>
            <th className="w-[38%] px-3 py-2 font-semibold" scope="col">
              Rooted Russian
            </th>
            <th className="w-[38%] px-3 py-2 font-semibold" scope="col">
              {comparison.name}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((key) => {
            const row = comparison.rows[key];
            if (!row) {
              return null;
            }
            return (
              <tr key={key}>
                <th
                  className="border-border text-muted-foreground border-t px-3 py-3 align-top font-normal"
                  scope="row"
                >
                  {ROW_LABELS[key]}
                </th>
                <Cell better={row.winner === "us"} value={OURS[key]} />
                <Cell better={row.winner === "them"} value={row.value} />
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
