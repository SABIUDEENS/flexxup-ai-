import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, userProfileTable } from "@workspace/db";
import {
  CreateUserProfileBody,
  GetUserProfileResponse,
  CreateUserProfileResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

function estimateMetabolism(data: {
  activityLevel: string;
  sleepHours: number;
  hungerLevel: string;
}): "fast" | "slow" {
  let score = 0;
  if (data.activityLevel === "high") score += 2;
  else if (data.activityLevel === "medium") score += 1;
  if (data.sleepHours >= 7 && data.sleepHours <= 9) score += 1;
  if (data.sleepHours < 6) score -= 1;
  if (data.hungerLevel === "high") score += 1;
  if (data.hungerLevel === "low") score -= 1;
  return score >= 2 ? "fast" : "slow";
}

router.get("/users/profile", async (req, res): Promise<void> => {
  const profiles = await db.select().from(userProfileTable).limit(1);
  if (!profiles[0]) {
    res.status(404).json({ error: "Profile not found" });
    return;
  }
  res.json(GetUserProfileResponse.parse(profiles[0]));
});

router.post("/users/profile", async (req, res): Promise<void> => {
  const parsed = CreateUserProfileBody.safeParse(req.body);
  if (!parsed.success) {
    req.log.warn({ errors: parsed.error.message }, "Invalid profile body");
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { heightCm, weightKg, age, goal, activityLevel, sleepHours, hungerLevel, experienceLevel } = parsed.data;
  const heightM = heightCm / 100;
  const bmi = parseFloat((weightKg / (heightM * heightM)).toFixed(1));
  const metabolism = estimateMetabolism({ activityLevel, sleepHours, hungerLevel });

  const existing = await db.select().from(userProfileTable).limit(1);

  if (existing[0]) {
    const [updated] = await db
      .update(userProfileTable)
      .set({ heightCm, weightKg, age, goal, bmi, activityLevel, sleepHours, hungerLevel, experienceLevel, metabolism })
      .where(eq(userProfileTable.id, existing[0].id))
      .returning();
    res.json(CreateUserProfileResponse.parse(updated));
    return;
  }

  const [profile] = await db
    .insert(userProfileTable)
    .values({ heightCm, weightKg, age, goal, bmi, activityLevel, sleepHours, hungerLevel, experienceLevel, metabolism })
    .returning();

  res.json(CreateUserProfileResponse.parse(profile));
});

export default router;
