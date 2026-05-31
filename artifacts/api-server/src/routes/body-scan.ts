import { Router, type IRouter } from "express";
import { desc } from "drizzle-orm";
import { db, bodyScansTable } from "@workspace/db";
import { openai } from "@workspace/integrations-openai-ai-server";
import { userProfileTable } from "@workspace/db";
import {
  AnalyzeBodyScanBody,
  AnalyzeBodyScanResponse,
  GetBodyScanHistoryResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.post("/body-scan/analyze", async (req, res): Promise<void> => {
  const parsed = AnalyzeBodyScanBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { imageBase64, mimeType = "image/jpeg" } = parsed.data;

  const profiles = await db.select().from(userProfileTable).limit(1);
  const profile = profiles[0] ?? null;

  const profileContext = profile
    ? `The person's stats: age ${profile.age}, height ${profile.heightCm}cm, weight ${profile.weightKg}kg, BMI ${profile.bmi?.toFixed(1)}, goal: ${profile.goal}, activity level: ${profile.activityLevel}.`
    : "No profile data available. Estimate purely from the image.";

  const weightKg = profile?.weightKg ?? 70;

  const systemPrompt = `You are an expert fitness AI that estimates body composition from photos.
Analyze the provided body photo and estimate body fat percentage with high accuracy.
Consider: visible muscle definition, fat distribution around waist/abdomen/limbs, body shape, and proportions.
Use the provided profile data for calibration.
${profileContext}

Respond ONLY with a valid JSON object (no markdown, no explanation) in exactly this format:
{
  "bodyFatPercent": <number, one decimal, e.g. 18.5>,
  "confidence": <integer 50-95, how confident you are>,
  "category": <one of: "lean"|"athletic"|"average"|"overweight"|"obese">,
  "notes": <string, 1-2 sentences of insight about body composition>
}

Category guidelines:
- lean: <10% men / <18% women
- athletic: 10-18% men / 18-25% women
- average: 18-25% men / 25-31% women
- overweight: 25-30% men / 31-36% women
- obese: >30% men / >36% women

Important: Estimates may vary ±3-5%. This is for fitness tracking only, not medical advice.`;

  let aiResult: {
    bodyFatPercent: number;
    confidence: number;
    category: string;
    notes: string;
  };

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: systemPrompt,
            },
            {
              type: "image_url",
              image_url: {
                url: `data:${mimeType};base64,${imageBase64}`,
                detail: "high",
              },
            },
          ],
        },
      ],
      max_tokens: 300,
    });

    const raw = completion.choices[0]?.message?.content ?? "";
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("No JSON in AI response");
    aiResult = JSON.parse(jsonMatch[0]);
  } catch (err) {
    req.log.error({ err }, "AI body scan analysis failed");
    res.status(500).json({ error: "AI analysis failed. Please try again." });
    return;
  }

  const bodyFatPercent = Number(aiResult.bodyFatPercent) || 20;
  const confidence = Number(aiResult.confidence) || 70;
  const category = aiResult.category || "average";
  const notes = aiResult.notes || null;

  const fatMassKg = Number(((bodyFatPercent / 100) * weightKg).toFixed(1));
  const leanMassKg = Number((weightKg - fatMassKg).toFixed(1));

  const bmi = profile
    ? Number(((profile.weightKg / ((profile.heightCm / 100) ** 2)).toFixed(1)))
    : null;

  const ffmi = profile && leanMassKg > 0
    ? Number((leanMassKg / ((profile.heightCm / 100) ** 2)).toFixed(1))
    : null;

  const [scan] = await db
    .insert(bodyScansTable)
    .values({ bodyFatPercent, confidence, category, leanMassKg, fatMassKg, bmi, ffmi, notes })
    .returning();

  res.json(AnalyzeBodyScanResponse.parse(scan));
});

router.get("/body-scan/history", async (req, res): Promise<void> => {
  const scans = await db
    .select()
    .from(bodyScansTable)
    .orderBy(desc(bodyScansTable.recordedAt));

  res.json(GetBodyScanHistoryResponse.parse(scans));
});

export default router;
