import { Router, type IRouter } from "express";
import healthRouter from "./health";
import patternaiRouter from "./patternai";
import storageRouter from "./storage";

const router: IRouter = Router();

router.use(healthRouter);
router.use(patternaiRouter);
router.use(storageRouter);

export default router;
