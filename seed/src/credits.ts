import sources from "../sources.json" with { type: "json" };

import type { Credit } from "./types";

/** Licence and attribution rows, from the `credits` list in sources.json. */
export const credits: Credit[] = sources.credits;
