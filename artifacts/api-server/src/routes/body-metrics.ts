import { Router, type IRouter } from "express";
import { desc, isNotNull } from "drizzle-orm";
import { db, bodyMetricsTable } from "@workspace/db";
import {
  CreateBodyMetricBody,
  ListBodyMetricsResponse,
  GetWeightHistoryResponse,
  GetWeightHistoryResponseItem,
  LogWeightBody,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/body-metrics", async (req, res): Promise<void> => {
  const metrics = await db
    .select()
    .from(bodyMetricsTable)
    .orderBy(desc(bodyMetricsTable.recordedAt));
  res.json(ListBodyMetricsResponse.parse(metrics));
});

router.post("/body-metrics", async (req, res): Promise<void> => {
  const parsed = CreateBodyMetricBody.safeParse(req.body);
  if (!parsed.success) {
    req.log.warn({ errors: parsed.error.message }, "Invalid body metric data");
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [metric] = await db
    .insert(bodyMetricsTable)
    .values({
      weightKg: parsed.data.weightKg ?? null,
      waistCm: parsed.data.waistCm ?? null,
      chestCm: parsed.data.chestCm ?? null,
      armsCm: parsed.data.armsCm ?? null,
    })
    .returning();

  res.status(201).json(metric);
});

router.get("/body-metrics/weight-history", async (req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(bodyMetricsTable)
    .where(isNotNull(bodyMetricsTable.weightKg))
    .orderBy(bodyMetricsTable.recordedAt);

  const entries = rows
    .filter((r) => r.weightKg !== null)
    .map((r) => ({ id: r.id, weightKg: r.weightKg as number, recordedAt: r.recordedAt }));

  res.json(GetWeightHistoryResponse.parse(entries));
});

router.post("/body-metrics/weight", async (req, res): Promise<void> => {
  const parsed = LogWeightBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [row] = await db
    .insert(bodyMetricsTable)
    .values({ weightKg: parsed.data.weightKg })
    .returning();

  res.status(201).json(
    GetWeightHistoryResponseItem.parse({
      id: row.id,
      weightKg: row.weightKg,
      recordedAt: row.recordedAt,
    })
  );
});

export default router;
