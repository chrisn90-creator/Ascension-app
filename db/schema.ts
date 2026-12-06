import { pgTable, text, integer, jsonb, timestamp } from "drizzle-orm/pg-core";

// One row per account: the whole app state as a JSON document, in the same format the app saves on the device.
export const userData = pgTable("user_data", {
  userId: text("user_id").primaryKey(),
  data: jsonb("data").notNull(),
  rev: integer("rev").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
