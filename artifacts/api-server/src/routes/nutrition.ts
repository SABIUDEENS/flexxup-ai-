import { Router, type IRouter } from "express";
import { db, nutritionEntriesTable } from "@workspace/db";
import { eq, gte } from "drizzle-orm";
import { openai } from "@workspace/integrations-openai-ai-server";
import {
  ListNutritionEntriesResponse,
  ListNutritionEntriesResponseItem,
  AnalyzeFoodResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/nutrition/entries", async (req, res): Promise<void> => {
  const date = (req.query.date as string) || new Date().toISOString().slice(0, 10);
  const entries = await db
    .select()
    .from(nutritionEntriesTable)
    .where(eq(nutritionEntriesTable.date, date))
    .orderBy(nutritionEntriesTable.createdAt);
  res.json(ListNutritionEntriesResponse.parse(entries));
});

router.post("/nutrition/entries", async (req, res): Promise<void> => {
  const { date, mealType, foodName, quantity, calories, proteinG, carbsG, fatG } = req.body as {
    date: string;
    mealType: string;
    foodName: string;
    quantity: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  };

  const [entry] = await db
    .insert(nutritionEntriesTable)
    .values({ date, mealType, foodName, quantity, calories, proteinG, carbsG, fatG })
    .returning();

  res.status(201).json(ListNutritionEntriesResponseItem.parse(entry));
});

router.delete("/nutrition/entries/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  const deleted = await db
    .delete(nutritionEntriesTable)
    .where(eq(nutritionEntriesTable.id, id))
    .returning();

  if (!deleted.length) {
    res.status(404).json({ error: "Entry not found" });
    return;
  }
  res.status(204).send();
});

router.get("/nutrition/weekly", async (req, res): Promise<void> => {
  const days: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push(d.toISOString().slice(0, 10));
  }

  const all = await db
    .select()
    .from(nutritionEntriesTable)
    .where(gte(nutritionEntriesTable.date, days[0]));

  const summary = days.map((date) => {
    const dayEntries = all.filter((e) => e.date === date);
    return {
      date,
      calories: dayEntries.reduce((s, e) => s + e.calories, 0),
      proteinG: Number(dayEntries.reduce((s, e) => s + e.proteinG, 0).toFixed(1)),
      carbsG:   Number(dayEntries.reduce((s, e) => s + e.carbsG, 0).toFixed(1)),
      fatG:     Number(dayEntries.reduce((s, e) => s + e.fatG, 0).toFixed(1)),
    };
  });

  res.json(summary);
});

router.post("/nutrition/analyze", async (req, res): Promise<void> => {
  const { text } = req.body as { text: string };

  const prompt = `You are a nutrition expert with deep knowledge of Indian and international foods.
Analyze this food input: "${text}"

Return ONLY a JSON object (no markdown, no code blocks) with these exact fields:
{
  "foodName": "readable food name",
  "quantity": "the quantity as described (e.g. '2 pieces', '200g', '1 bowl')",
  "calories": <integer>,
  "proteinG": <number with 1 decimal>,
  "carbsG": <number with 1 decimal>,
  "fatG": <number with 1 decimal>
}

Be accurate. For Indian foods like idli, dosa, dal, roti, biryani, etc., use realistic nutritional values.`;

  const completion = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [{ role: "user", content: prompt }],
    temperature: 0.1,
    max_tokens: 200,
  });

  const raw = completion.choices[0]?.message?.content ?? "{}";
  let parsed: {
    foodName: string;
    quantity: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  };

  try {
    parsed = JSON.parse(raw.trim());
  } catch {
    parsed = { foodName: text, quantity: "1 serving", calories: 100, proteinG: 5, carbsG: 15, fatG: 3 };
  }

  res.json(
    AnalyzeFoodResponse.parse({
      foodName: parsed.foodName ?? text,
      quantity: parsed.quantity ?? "1 serving",
      calories: Math.round(parsed.calories ?? 100),
      proteinG: Number((parsed.proteinG ?? 5).toFixed(1)),
      carbsG: Number((parsed.carbsG ?? 15).toFixed(1)),
      fatG: Number((parsed.fatG ?? 3).toFixed(1)),
    })
  );
});

export default router;
