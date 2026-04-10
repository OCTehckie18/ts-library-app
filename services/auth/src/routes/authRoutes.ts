import { Router } from "express";
import { AuthController } from "../controllers/authController.js";
import passport from "passport";

const router = Router();

// Local auth routes
router.post("/register", AuthController.register);
router.post("/login", AuthController.login);
router.post("/refresh", AuthController.refreshToken);
router.post("/logout", AuthController.logout);

// To get current user details
router.get("/me", AuthController.getCurrentUser);
// To get all registered users (for chat/DMs)
router.get("/users", AuthController.getUsers);

// Google OAuth routes
router.get("/google", passport.authenticate("google"));
router.get(
  "/google/callback",
  passport.authenticate("google", { session: false, failureRedirect: "/login" }),
  (req, res) => {
    // Generate tokens and redirect or respond
    // In a real app we might redirect to a frontend with token in URL or set cookies
    res.json({ success: true, user: req.user });
  }
);

// GitHub OAuth routes
router.get("/github", passport.authenticate("github"));
router.get(
  "/github/callback",
  passport.authenticate("github", { session: false, failureRedirect: "/login" }),
  (req, res) => {
    res.json({ success: true, user: req.user });
  }
);

export default router;
