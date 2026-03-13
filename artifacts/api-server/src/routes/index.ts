import { Router, type IRouter } from "express";
import healthRouter from "./health";
import restaurantsRouter from "./restaurants";
import reservationsRouter from "./reservations";
import lookupRouter from "./lookup";
import bulkImportRouter from "./bulk-import";
import githubRouter from "./github";

const router: IRouter = Router();

router.use(healthRouter);
router.use(lookupRouter);
router.use(bulkImportRouter);
router.use(restaurantsRouter);
router.use(reservationsRouter);
router.use(githubRouter);

export default router;
