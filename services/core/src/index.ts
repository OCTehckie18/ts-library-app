import { config } from "dotenv";
import { join } from "path";

const envPath = join(process.cwd(), "../..", ".env");
config({ path: envPath });

import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { ApolloServer } from "@apollo/server";
import { expressMiddleware } from "@apollo/server/express4";
import { typeDefs } from "./graphql/schema.js";
import { resolvers, Context } from "./graphql/resolvers.js";
import { uploadRouter } from "./routes/uploadRouter.js";
import { BorrowRecord, BorrowStatus } from "./models/BorrowRecord.js";
import { Book } from "./models/Book.js";
import { UPLOAD_DIR } from "./services/pdfService.js";

const PORT = process.env.CORE_PORT ?? 3002;
const MONGO_URI =
  process.env.CORE_MONGO_URI ?? "mongodb://localhost:27017/edulibrary_core";

const app = express();

// CORS must be configured BEFORE routes and static serving
app.use(
  cors({
    origin: process.env.ALLOWED_ORIGINS?.split(",") ?? [
      "http://localhost:5173",
      "http://localhost:3000",
    ],
    credentials: true,
  })
);

// Serve uploaded PDFs as static files (Docker-volume backed)
app.use("/uploads", express.static(UPLOAD_DIR));



app.use(express.json({ limit: "10mb" }));

// Health check
app.get("/health", (_req, res) => {
  res.json({ status: "healthy", service: "core" });
});

// ── PDF Upload Router (multipart, before JSON middleware) ─────────────────────
app.use("/upload", uploadRouter);

// ── Borrow Expiry Cron Job ────────────────────────────────────────────────────
// Runs every 30 minutes. Marks ACTIVE borrows past dueDate as EXPIRED
// and restores availableCopies so others can borrow.
async function runExpiryJob() {
  try {
    const now = new Date();
    const expired = await BorrowRecord.find({
      status: BorrowStatus.ACTIVE,
      dueDate: { $lt: now },
    }).lean();

    if (expired.length === 0) return;

    const borrowIds = expired.map((r) => r._id);
    const bookIds = [...new Set(expired.map((r) => r.bookId.toString()))];

    await BorrowRecord.updateMany(
      { _id: { $in: borrowIds } },
      { $set: { status: BorrowStatus.EXPIRED, autoExpired: true } }
    );

    // Restore availability (count expired per book)
    const countMap: Record<string, number> = {};
    for (const r of expired) {
      const key = r.bookId.toString();
      countMap[key] = (countMap[key] ?? 0) + 1;
    }
    await Promise.all(
      bookIds.map((id) =>
        Book.findByIdAndUpdate(id, {
          $inc: { availableCopies: countMap[id] ?? 1 },
        })
      )
    );

    console.log(`[Expiry] Auto-expired ${expired.length} borrow(s)`);
  } catch (err) {
    console.error("[Expiry] Error running expiry job:", err);
  }
}

async function start() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log("Connected to MongoDB for Core Service");

    // Apollo GraphQL
    const server = new ApolloServer<Context>({
      typeDefs,
      resolvers,
    });
    await server.start();

    app.use(
      "/graphql",
      expressMiddleware(server, {
        context: async ({ req }) => ({
          userId: req.headers["x-user-id"] as string | undefined,
          userRole: req.headers["x-user-role"] as string | undefined,
        }),
      })
    );

    app.listen(PORT, () => {
      console.log(`Core Service running on port ${PORT}`);
      console.log(`GraphQL endpoint: http://localhost:${PORT}/graphql`);
      console.log(`PDF uploads served at: http://localhost:${PORT}/uploads/`);
    });

    // Start the expiry cron (every 30 min)
    setInterval(runExpiryJob, 30 * 60 * 1000);
    // Run once at startup too
    runExpiryJob();
  } catch (error) {
    console.error("Failed to start Core Service:", error);
    process.exit(1);
  }
}

start();
