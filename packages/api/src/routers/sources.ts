import { contentSource } from "@rooted-ru/db/schema/content";
import { asc } from "drizzle-orm";

import { publicProcedure } from "../index";

export const sourcesRouter = {
  /** Sources & licences: who the content comes from and under what licence. */
  list: publicProcedure.handler(({ context }) =>
    context.db
      .select({
        attribution: contentSource.attribution,
        id: contentSource.id,
        licence: contentSource.licence,
        licenceUrl: contentSource.licenceUrl,
        name: contentSource.name,
        url: contentSource.url,
      })
      .from(contentSource)
      .orderBy(asc(contentSource.position))
  ),
};
