import { config } from "dotenv";
import { join } from "path";

// Load .env from project root (2 levels up from services/auth)
config({ path: join(process.cwd(), "../..", ".env") });

import express from "express";
import mongoose from "mongoose";

import authRoutes from "./routes/authRoutes.js";
import passport from "passport";
import { configureOAuth } from "./oauth/strategies.js";

const PORT = process.env.AUTH_PORT ?? 3001;
const MONGO_URI =
  process.env.AUTH_MONGO_URI ?? "mongodb://localhost:27017/edulibrary_auth";

const app = express();

app.use(express.json());


// Configure OAuth strategies
app.use(passport.initialize());
configureOAuth();

// Routes
app.use("/auth", authRoutes);

app.get("/health", (_req, res) => {
  res.json({ status: "healthy", service: "auth" });
});

async function start() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log("Connected to MongoDB for Auth Service");

    app.listen(PORT, () => {
      console.log(`Auth Service running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start Auth Service:", error);
    process.exit(1);
  }
}

start();
