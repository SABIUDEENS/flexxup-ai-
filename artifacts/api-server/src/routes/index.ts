import { Router, type IRouter } from "express";
import healthRouter from "./health";
import usersRouter from "./users";
import workoutsRouter from "./workouts";
import progressRouter from "./progress";
import bodyMetricsRouter from "./body-metrics";
import dietRouter from "./diet";
import aiRouter from "./ai";
import nutritionRouter from "./nutrition";
import bodyScanRouter from "./body-scan";

const router: IRouter = Router();

router.use(healthRouter);
router.use(usersRouter);
router.use(workoutsRouter);
router.use(progressRouter);
router.use(bodyMetricsRouter);
router.use(dietRouter);
router.use(aiRouter);
router.use(nutritionRouter);
router.use(bodyScanRouter);

export default router;
