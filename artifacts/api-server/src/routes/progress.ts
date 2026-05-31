import { Router, type IRouter } from "express";
import { desc } from "drizzle-orm";
import { db, workoutsTable, userProfileTable } from "@workspace/db";
import { GetProgressSummaryResponse } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/progress/summary", async (req, res): Promise<void> => {
  const [allWorkouts, profileRows] = await Promise.all([
    db.select().from(workoutsTable).orderBy(desc(workoutsTable.createdAt)),
    db.select().from(userProfileTable).limit(1),
  ]);

  const totalWorkouts = allWorkouts.length;
  const completedWorkouts = allWorkouts.filter((w) => w.completed).length;
  const totalReps = allWorkouts.reduce((sum, w) => sum + (w.totalReps ?? 0), 0);

  const oneWeekAgo = new Date();
  oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
  const weeklyReps = allWorkouts
    .filter((w) => w.createdAt && new Date(w.createdAt) >= oneWeekAgo)
    .reduce((sum, w) => sum + (w.totalReps ?? 0), 0);

  // ── Streak calculation (fixed) ─────────────────────────────────────────────
  // Build a set of date strings for completed workouts
  let currentStreak = 0;
  const completedDates = allWorkouts
    .filter((w) => w.completed && w.completedAt)
    .map((w) => {
      const d = new Date(w.completedAt!);
      return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    });

  const uniqueDates = [...new Set(completedDates)];

  if (uniqueDates.length > 0) {
    const checkDate = new Date();
    const todayKey = `${checkDate.getFullYear()}-${checkDate.getMonth()}-${checkDate.getDate()}`;

    // If the user hasn't worked out today yet, start checking from yesterday
    // so a user who worked out 5 days in a row still sees their full streak
    if (!uniqueDates.includes(todayKey)) {
      checkDate.setDate(checkDate.getDate() - 1);
    }

    for (let i = 0; i < 365; i++) {
      const key = `${checkDate.getFullYear()}-${checkDate.getMonth()}-${checkDate.getDate()}`;
      if (uniqueDates.includes(key)) {
        currentStreak++;
        checkDate.setDate(checkDate.getDate() - 1);
      } else {
        break;
      }
    }
  }

  // Weight history: one entry per workout date (using profile weight as current)
  const weightHistory: Array<{ date: string; weightKg: number }> = [];
  const currentWeight = profileRows[0]?.weightKg;
  if (currentWeight) {
    const seen = new Set<string>();
    for (const w of [...allWorkouts].reverse()) {
      const d = new Date(w.createdAt);
      const dateKey = d.toISOString().split("T")[0];
      if (!seen.has(dateKey)) {
        seen.add(dateKey);
        weightHistory.push({ date: dateKey, weightKg: currentWeight });
      }
    }
  }

  const recentWorkouts = allWorkouts.slice(0, 5);

  res.json(
    GetProgressSummaryResponse.parse({
      totalWorkouts,
      totalReps,
      completedWorkouts,
      recentWorkouts,
      weeklyReps,
      currentStreak,
      weightHistory,
    })
  );
});

export default router;
