import { sqliteTable, text, integer, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from 'drizzle-orm';
import { user } from "./user";
import { orderStatus, paymentProviders } from "../../constants";

export { orderStatus, paymentProviders };

export const order = sqliteTable("order", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: 'cascade' }),
  amount: text("amount").notNull(),
  currency: text("currency").notNull(),
  planId: text("plan_id").notNull(),
  status: text("status").notNull(),
  provider: text("provider").notNull(),
  providerOrderId: text("provider_order_id"),
  metadata: text("metadata", { mode: 'json' }),
  createdAt: integer("created_at", { mode: 'timestamp' }).$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: 'timestamp' }).$defaultFn(() => new Date()),
}, table => [uniqueIndex('order_body_mini_once_per_user').on(table.userId)
  .where(sql`${table.planId} = 'bodyMini' AND ${table.status} IN ('pending', 'paid', 'refunded')`)]);
