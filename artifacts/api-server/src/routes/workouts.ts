import { Router, type IRouter } from "express";
import { eq, desc } from "drizzle-orm";
import { db, workoutsTable } from "@workspace/db";
import {
  CreateWorkoutBody,
  GetWorkoutResponse,
  ListWorkoutsResponse,
  UpdateWorkoutResponse,
  UpdateWorkoutBody,
} from "@workspace/api-zod";

const router: IRouter = Router();

type ExerciseRow = {
  name: string;
  type: string;
  sets: number;
  repsPerSet: number;
  completedSets: number;
  completedReps: number;
};

function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, val));
}

function buildExercise(name: string, type: string, sets: number, repsPerSet: number): ExerciseRow {
  return { name, type, sets, repsPerSet, completedSets: 0, completedReps: 0 };
}

function baseExercises(goal: string, workoutType: string): ExerciseRow[] {
  const isGain = goal === "muscle_gain";
  const isFat = goal === "fat_loss";

  if (workoutType === "lower_body") {
    return [
      buildExercise("Squats", "squat", isGain ? 4 : 3, isGain ? 15 : 12),
      buildExercise("Lunges", "lunge", isGain ? 4 : 3, isGain ? 12 : 10),
      buildExercise("High Knees", "high_knees", 2, isFat ? 40 : 30),
      buildExercise("Plank", "plank", 2, isGain ? 45 : 30),
    ];
  }

  if (workoutType === "upper_body") {
    return [
      buildExercise("Push-ups", "pushup", isGain ? 4 : 3, isGain ? 12 : 10),
      buildExercise("Shoulder Press", "shoulder_press", isGain ? 3 : 2, isGain ? 12 : 10),
      buildExercise("Bicep Curls", "bicep_curl", isGain ? 3 : 2, 12),
      buildExercise("Plank", "plank", 3, isGain ? 45 : 30),
    ];
  }

  // full_body
  const sqSets = isFat ? 3 : 4;
  const puSets = isFat ? 3 : 4;
  return [
    buildExercise("Squats", "squat", sqSets, isGain ? 12 : 10),
    buildExercise("Push-ups", "pushup", puSets, isGain ? 10 : 8),
    buildExercise("Lunges", "lunge", 2, 10),
    buildExercise("Mountain Climbers", "mountain_climber", 2, isFat ? 30 : 20),
    buildExercise("Jumping Jacks", "jumping_jack", 2, isFat ? 30 : 20),
    buildExercise("Plank", "plank", 2, isGain ? 45 : 30),
  ];
}

async function generateExercises(goal: string, workoutType: string): Promise<ExerciseRow[]> {
  const base = baseExercises(goal, workoutType);

  const [lastWorkout] = await db
    .select()
    .from(workoutsTable)
    .where(eq(workoutsTable.workoutType, workoutType))
    .orderBy(desc(workoutsTable.createdAt))
    .limit(1);

  if (lastWorkout && lastWorkout.completed) {
    const adj = lastWorkout.success === true ? 2 : lastWorkout.success === false ? -2 : 0;
    return base.map((ex) => ({
      ...ex,
      repsPerSet: ex.type === "plank"
        ? clamp(ex.repsPerSet + adj * 5, 15, 120)
        : clamp(ex.repsPerSet + adj, 4, 40),
    }));
  }

  return base;
}

// ─── GET /workouts ────────────────────────────────────────────────────────────

router.get("/workouts", async (req, res) => {
  const rows = await db
    .select()
    .from(workoutsTable)
    .orderBy(desc(workoutsTable.createdAt))
    .limit(50);

  const parsed = ListWorkoutsResponse.safeParse(rows);
  if (!parsed.success) {
    req.log.error({ err: parsed.error }, "workouts list parse error");
    res.status(500).json({ error: "Internal error" });
    return;
  }
  res.json(parsed.data);
});

// ─── POST /workouts ───────────────────────────────────────────────────────────

router.post("/workouts", async (req, res) => {
  const parsed = CreateWorkoutBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { goal, workoutType } = parsed.data;
  const exercises = await generateExercises(goal, workoutType ?? "full_body");

  const [row] = await db
    .insert(workoutsTable)
    .values({
      goal,
      workoutType: workoutType ?? "full_body",
      exercises,
      totalReps: 0,
      completed: false,
    })
    .returning();

  const out = GetWorkoutResponse.safeParse(row);
  if (!out.success) {
    req.log.error({ err: out.error }, "workout insert parse error");
    res.status(500).json({ error: "Internal error" });
    return;
  }
  res.status(201).json(out.data);
});

// ─── GET /workouts/:id ────────────────────────────────────────────────────────

router.get("/workouts/:id", async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [row] = await db.select().from(workoutsTable).where(eq(workoutsTable.id, id)).limit(1);
  if (!row) { res.status(404).json({ error: "Not found" }); return; }

  const parsed = GetWorkoutResponse.safeParse(row);
  if (!parsed.success) { res.status(500).json({ error: "Internal error" }); return; }
  res.json(parsed.data);
});

// ─── PATCH /workouts/:id ──────────────────────────────────────────────────────

router.patch("/workouts/:id", async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const parsed = UpdateWorkoutBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.flatten() }); return; }

  const updateData: Partial<typeof workoutsTable.$inferInsert> = {};
  if (parsed.data.completed !== undefined) updateData.completed = parsed.data.completed;
  if (parsed.data.totalReps !== undefined) updateData.totalReps = parsed.data.totalReps;
  if (parsed.data.exercises !== undefined) updateData.exercises = parsed.data.exercises;
  if ((parsed.data as any).success !== undefined) updateData.success = (parsed.data as any).success;
  if ((parsed.data as any).durationSeconds !== undefined) updateData.durationSeconds = (parsed.data as any).durationSeconds;
  if (parsed.data.completed) updateData.completedAt = new Date();

  const [row] = await db.update(workoutsTable).set(updateData).where(eq(workoutsTable.id, id)).returning();
  if (!row) { res.status(404).json({ error: "Not found" }); return; }

  const out = UpdateWorkoutResponse.safeParse(row);
  if (!out.success) { res.status(500).json({ error: "Internal error" }); return; }
  res.json(out.data);
});

export default router;
