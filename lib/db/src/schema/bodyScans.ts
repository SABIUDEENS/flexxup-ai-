import { pgTable, serial, real, integer, text, timestamp } from "drizzle-orm/pg-core";

export const bodyScansTable = pgTable("body_scans", {
  id: serial("id").primaryKey(),
  bodyFatPercent: real("body_fat_percent").notNull(),
  confidence: integer("confidence").notNull(),
  category: text("category").notNull(),
  leanMassKg: real("lean_mass_kg").notNull(),
  fatMassKg: real("fat_mass_kg").notNull(),
  bmi: real("bmi"),
  ffmi: real("ffmi"),
  notes: text("notes"),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
});

export type BodyScan = typeof bodyScansTable.$inferSelect;
