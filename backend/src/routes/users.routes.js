import { Router } from "express";
import { addToHistory, getMe, getUserHistory, login, logout, register } from "../controllers/user.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";

const router = Router();

router.route("/login").post(login);
router.route("/register").post(register);
router.route("/logout").post(requireAuth, logout);
router.route("/me").get(requireAuth, getMe);
router.route("/add_to_activity").post(requireAuth, addToHistory);
router.route("/get_all_activity").get(requireAuth, getUserHistory);

export default router;
