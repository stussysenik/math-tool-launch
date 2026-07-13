import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { VerdictCache } from "@math/factory";
import { verdictCache } from "./schema";

export { verdictCache } from "./schema";

/** Postgres-backed VerdictCache. The thinnest typed layer over one table. */
export const pgVerdictCache = (databaseUrl: string): VerdictCache => {
  const db = drizzle(postgres(databaseUrl));
  return {
    get: async (key) => {
      const rows = await db
        .select({ verdict: verdictCache.verdict })
        .from(verdictCache)
        .where(eq(verdictCache.claimHash, key))
        .limit(1);
      return rows[0]?.verdict;
    },
    set: async (key, verdict) => {
      // tier is recoverable from how the key was built; stored for ops queries
      const tier = verdict === "passed" || verdict === "failed" ? "tier1" : "tier2";
      await db.insert(verdictCache).values({ claimHash: key, tier, verdict }).onConflictDoNothing();
    },
  };
};
