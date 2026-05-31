import { pgTable, serial, real, integer, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const userProfileTable = pgTable("user_profile", {
  id: serial("id").primaryKey(),
  heightCm: real("height_cm").notNull(),
  weightKg: real("weight_kg").notNull(),
  age: integer("age").notNull(),
  goal: text("goal").notNull(),
  bmi: real("bmi").notNull(),
  activityLevel: text("activity_level").notNull().default("medium"),
  sleepHours: real("sleep_hours").notNull().default(7),
  hungerLevel: text("hunger_level").notNull().default("medium"),
  experienceLevel: text("experience_level").notNull().default("beginner"),
  metabolism: text("metabolism").notNull().default("slow"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertUserProfileSchema = createInsertSchema(userProfileTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertUserProfile = z.infer<typeof insertUserProfileSchema>;
export type UserProfile = typeof userProfileTable.$inferSelect;
