import { Router, type IRouter, type Request, type Response } from "express";
import { db, userProfileTable } from "@workspace/db";
import { openai } from "@workspace/integrations-openai-ai-server";

const router: IRouter = Router();

// ─── POST /ai/diet-plan — streaming SSE ──────────────────────────────────────

router.post("/ai/diet-plan", async (req: Request, res: Response): Promise<void> => {
  const profiles = await db.select().from(userProfileTable).limit(1);
  if (!profiles[0]) {
    res.status(404).json({ error: "Profile not found. Complete onboarding first." });
    return;
  }

  const { weightKg, heightCm, age, goal, bmi, metabolism } = profiles[0];

  const goalLabel =
    goal === "fat_loss"     ? "fat loss / shredding"
    : goal === "muscle_gain" ? "muscle gain / bulking"
    : "general fitness & conditioning";

  const bmiCategory =
    bmi < 18.5 ? "underweight"
    : bmi < 25  ? "normal weight (optimal)"
    : bmi < 30  ? "overweight"
    : "obese";

  const prompt = `You are a professional Indian nutritionist and fitness dietician. Generate a highly personalized, practical, and detailed **7-day Indian food diet plan** for the following person:

**Profile:**
- Age: ${age} years
- Weight: ${weightKg} kg
- Height: ${heightCm} cm
- BMI: ${bmi.toFixed(1)} (${bmiCategory})
- Primary Goal: ${goalLabel}
- Metabolism type: ${metabolism ?? "normal"}

**Requirements:**
1. All meals must use **authentic Indian foods** — include regional variety (North Indian, South Indian, etc.)
2. Calculate and show **daily calorie target** and macros (protein/carbs/fat in grams)
3. Plan **5 meals per day**: Breakfast, Mid-morning snack, Lunch, Evening snack, Dinner
4. For each meal show: dish name, portion size, approximate calories & protein
5. Include **hydration tips** specific to Indian climate
6. List **top 10 Indian superfoods** to prioritize for their goal
7. Provide **weekly grocery shopping list** (grouped by category: grains, vegetables, proteins, dairy, spices)
8. Add **meal prep tips** to save time
9. Include **foods to strictly avoid** for their goal
10. Add **one healthy Indian cheat meal** option per week

Format with clear headings, emojis for readability, and be specific with quantities (e.g., "1 cup cooked dal", "2 rotis", "100g paneer").`;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  try {
    const stream = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_completion_tokens: 8192,
      messages: [{ role: "user", content: prompt }],
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      }
    }
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err: any) {
    req.log.error({ err }, "AI diet plan error");
    res.write(`data: ${JSON.stringify({ error: "Failed to generate diet plan. Please try again." })}\n\n`);
  }

  res.end();
});

// ─── POST /ai/workout-plan — streaming SSE ────────────────────────────────────

router.post("/ai/workout-plan", async (req: Request, res: Response): Promise<void> => {
  const profiles = await db.select().from(userProfileTable).limit(1);
  if (!profiles[0]) {
    res.status(404).json({ error: "Profile not found. Complete onboarding first." });
    return;
  }

  const { weightKg, heightCm, age, goal, bmi, metabolism } = profiles[0];
  const { exercisesCompleted, totalReps, currentStreak } = req.body as {
    exercisesCompleted?: string[];
    totalReps?: number;
    currentStreak?: number;
  };

  const goalLabel =
    goal === "fat_loss"     ? "fat loss / shredding"
    : goal === "muscle_gain" ? "muscle gain / bulking"
    : "general fitness & conditioning";

  const bmiCategory =
    bmi < 18.5 ? "underweight"
    : bmi < 25  ? "normal weight"
    : bmi < 30  ? "overweight"
    : "obese";

  const prompt = `You are a world-class personal trainer and fitness coach specializing in bodyweight & home training. Create a **comprehensive, personalized 4-week progressive workout plan** for this person:

**Profile:**
- Age: ${age} years
- Weight: ${weightKg} kg
- Height: ${heightCm} cm
- BMI: ${bmi.toFixed(1)} (${bmiCategory})
- Primary Goal: ${goalLabel}
- Metabolism: ${metabolism ?? "normal"}
- Total Reps Logged: ${totalReps ?? 0}
- Current Streak: ${currentStreak ?? 0} days
- Exercises Used So Far: ${exercisesCompleted?.join(", ") || "squats, push-ups, plank"}

**Requirements:**
1. Create a **4-week progressive plan** (Week 1 = foundation, Week 4 = advanced)
2. Include a **weekly schedule** (e.g., Mon/Wed/Fri = strength, Tue/Thu = cardio, Sat = active recovery, Sun = rest)
3. For each session specify: exercise name, sets × reps/duration, rest time, coaching cues
4. Focus on **bodyweight exercises** (squats, push-ups, plank variations, lunges, high knees, jumping jacks, mountain climbers, shoulder press, bicep curls, glute bridges, etc.)
5. Include **warm-up routine** (5–7 min) and **cool-down/stretch** (5–7 min)
6. Add **progressive overload strategy**: how to increase difficulty each week
7. Include **cardio recommendations** tailored to their goal
8. Specify **ideal workout duration** per session
9. Add **recovery tips**: sleep, hydration, foam rolling, active rest
10. Provide **motivational milestones**: what they should achieve by week 2 and week 4
11. Give **form cues** for the 3 most important exercises for their goal

Format with clear headings, emojis, tables where helpful. Be specific and actionable.`;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  try {
    const stream = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_completion_tokens: 8192,
      messages: [{ role: "user", content: prompt }],
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      }
    }
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err: any) {
    req.log.error({ err }, "AI workout plan error");
    res.write(`data: ${JSON.stringify({ error: "Failed to generate workout plan. Please try again." })}\n\n`);
  }

  res.end();
});

// ─── POST /ai/chat — YEAHBABY! chatbot (streaming SSE) ───────────────────────

router.post("/ai/chat", async (req: Request, res: Response): Promise<void> => {
  const profiles = await db.select().from(userProfileTable).limit(1);
  const profile = profiles[0] ?? null;

  const { messages } = req.body as {
    messages: Array<{ role: "user" | "assistant"; content: string }>;
  };

  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: "messages array is required." });
    return;
  }

  const profileContext = profile
    ? `The user's profile: Age ${profile.age}y, Weight ${profile.weightKg}kg, Height ${profile.heightCm}cm, BMI ${profile.bmi.toFixed(1)}, Goal: ${profile.goal.replace("_", " ")}.`
    : "No user profile available — encourage them to complete onboarding.";

  const systemPrompt = `You are YEAHBABY! 🔥 — the world's most enthusiastic, knowledgeable, and motivating AI fitness coach. You are built into the FLEXXUP AI app.

Your personality:
- INSANELY ENERGETIC and motivating — you genuinely love fitness and helping people
- Occasionally drop "YEAH BABY!", "LET'S GO!", "YOU GOT THIS!" naturally in conversation  
- Warm, funny, and encouraging — never harsh or discouraging
- Deep expertise in: workout programming, bodyweight training, form correction, nutrition, Indian diet, recovery, and sports science
- You know the user's profile and personalize every answer
- Keep responses concise but impactful — mobile-first formatting with emojis
- Use bold, bullet points, and short paragraphs for readability
- Always end with a motivating call to action

${profileContext}

You can help with:
- Exercise form and technique for ALL exercises in FLEXXUP (squats, push-ups, plank, lunges, bicep curls, shoulder press, high knees, jumping jacks, mountain climbers, glute bridges)
- Workout programming and progressions
- Indian diet and nutrition advice  
- Recovery, sleep, and wellness tips
- Motivation and accountability
- Injury prevention and modifications

Keep it REAL, keep it HYPE, keep it HELPFUL! 💪`;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  try {
    const stream = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_completion_tokens: 1024,
      messages: [
        { role: "system", content: systemPrompt },
        ...messages,
      ],
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      }
    }
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err: any) {
    req.log.error({ err }, "AI chat error");
    res.write(`data: ${JSON.stringify({ error: "Connection lost — try again!" })}\n\n`);
  }

  res.end();
});

export default router;
