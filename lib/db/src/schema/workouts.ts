import { pgTable, serial, text, integer, boolean, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const workoutsTable = pgTable("workouts", {
  id: serial("id").primaryKey(),
  goal: text("goal").notNull(),
  workoutType: text("workout_type").notNull().default("full_body"),
  exercises: jsonb("exercises").notNull().$type<Array<{
    name: string;
    type: string;
    sets: number;
    repsPerSet: number;
    completedSets: number;
    completedReps: number;
  }>>(),
  totalReps: integer("total_reps").notNull().default(0),
  durationSeconds: integer("duration_seconds"),
  completed: boolean("completed").notNull().default(false),
  success: boolean("success"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertWorkoutSchema = createInsertSchema(workoutsTable).omit({ id: true, createdAt: true });
export type InsertWorkout = z.infer<typeof insertWorkoutSchema>;
export type Workout = typeof workoutsTable.$inferSelect;
