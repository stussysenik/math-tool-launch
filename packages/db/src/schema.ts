import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * A claim is proved once, ever (design D2). `claim_hash` is already
 * tier-scoped (see @math/factory claimHash); `tier` is kept as a plain
 * column for observability queries only.
 */
export const verdictCache = pgTable("verdict_cache", {
  claimHash: text("claim_hash").primaryKey(),
  tier: text("tier").notNull(),
  verdict: text("verdict").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
