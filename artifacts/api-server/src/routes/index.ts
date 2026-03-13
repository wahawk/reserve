import { Router, type IRouter } from "express";
import healthRouter from "./health";
import restaurantsRouter from "./restaurants";
import reservationsRouter from "./reservations";
import lookupRouter from "./lookup";
import bulkImportRouter from "./bulk-import";

const router: IRouter = Router();

router.use(healthRouter);
router.use(lookupRouter);
router.use(bulkImportRouter);
router.use(restaurantsRouter);
router.use(reservationsRouter);

export default router;
