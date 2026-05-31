import { Router, type IRouter } from "express";
import { db, userProfileTable } from "@workspace/db";
import { GetDietPlanResponse } from "@workspace/api-zod";

const router: IRouter = Router();

const FAT_LOSS_MEALS = [
  "Grilled chicken breast + steamed broccoli + quinoa",
  "Egg white omelette with spinach and mushrooms",
  "Tuna salad on whole-grain lettuce wraps",
  "Greek yogurt with berries and flaxseeds",
  "Lentil soup with mixed vegetables",
];

const MUSCLE_GAIN_MEALS = [
  "Steak + sweet potato + asparagus",
  "Whole eggs scrambled with oats and banana",
  "Salmon with brown rice and green beans",
  "Cottage cheese with peanut butter and almonds",
  "Turkey burger on whole-grain bun with avocado",
];

const GENERAL_MEALS = [
  "Grilled fish with roasted vegetables",
  "Chicken stir-fry with rice noodles",
  "Mixed bean salad with olive oil dressing",
  "Smoothie with protein powder, oats, banana, and milk",
  "Whole-grain pasta with tomato sauce and lean beef",
];

router.get("/diet-plan", async (req, res): Promise<void> => {
  const profiles = await db.select().from(userProfileTable).limit(1);
  if (!profiles[0]) {
    res.status(404).json({ error: "Profile not found. Complete onboarding first." });
    return;
  }

  const { weightKg, heightCm, age, goal, metabolism, activityLevel } = profiles[0];

  // ── TDEE via Mifflin-St Jeor (averaged male/female formula) ────────────────
  // Full male: BMR = 10*w + 6.25*h - 5*a + 5
  // Full female: BMR = 10*w + 6.25*h - 5*a - 161
  // Average offset: (5 + -161) / 2 = -78
  const bmr = 10 * weightKg + 6.25 * heightCm - 5 * age - 78;

  const activityMultiplier =
    activityLevel === "high"   ? 1.725
    : activityLevel === "medium" ? 1.55
    : 1.375; // low / sedentary

  let calories = Math.round(bmr * activityMultiplier);

  // Goal adjustment
  if (goal === "fat_loss")    calories -= 500;
  if (goal === "muscle_gain") calories += 300;
  // general: maintenance

  // Metabolism adjustment
  if (metabolism === "fast") calories += 150;
  if (metabolism === "slow") calories -= 100;

  // Floor at 1200 kcal to stay safe
  calories = Math.max(1200, calories);

  const proteinG = Math.round(weightKg * 1.8);
  const fatG = Math.round((calories * 0.25) / 9);
  const carbsG = Math.max(0, Math.round((calories - proteinG * 4 - fatG * 9) / 4));

  const meals =
    goal === "fat_loss" ? FAT_LOSS_MEALS : goal === "muscle_gain" ? MUSCLE_GAIN_MEALS : GENERAL_MEALS;

  res.json(
    GetDietPlanResponse.parse({
      calories,
      proteinG,
      carbsG,
      fatG,
      goal,
      metabolism,
      mealSuggestions: meals,
    })
  );
});

export default router;
