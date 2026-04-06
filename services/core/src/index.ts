import express from "express";
import cors from "cors";
import mongoose from "mongoose";

const PORT = process.env.CORE_PORT ?? 3002;
const MONGO_URI = process.env.CORE_MONGO_URI ?? "mongodb://localhost:27017/edulibrary_core";

const app = express();
app.use(express.json());
app.use(cors());

app.get("/health", (req, res) => {
  res.json({ status: "healthy", service: "core" });
});

async function start() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log("Connected to MongoDB for Core Service");
    
    app.listen(PORT, () => {
      console.log(`Core Service running on port ${PORT}`);
      // GraphQL API and other routes to be initialized here...
    });
  } catch (error) {
    console.error("Failed to start Core Service:", error);
    process.exit(1);
  }
}

start();
