import { sqliteTable, text } from "void/schema-d1";

export const entries = sqliteTable("entries", {
  date: text("date").primaryKey(),
  body: text("body").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});
