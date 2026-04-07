import { config } from "dotenv";
import { join } from "path";

// Load .env from project root (2 levels up from services/core)
const envPath = join(process.cwd(), "../..", ".env");
config({ path: envPath });

import express from "express";

import mongoose from "mongoose";

const PORT = process.env.CORE_PORT ?? 3002;
const MONGO_URI =
  process.env.CORE_MONGO_URI ?? "mongodb://localhost:27017/edulibrary_core";

const app = express();
app.use(express.json());


app.get("/health", (_req, res) => {
  res.json({ status: "healthy", service: "core" });
});

import { ApolloServer } from "@apollo/server";
import { expressMiddleware } from "@apollo/server/express4";
import { typeDefs } from "./graphql/schema.js";
import { resolvers, Context } from "./graphql/resolvers.js";

async function start() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log("Connected to MongoDB for Core Service");

    // Setup Apollo Server
    const server = new ApolloServer<Context>({
      typeDefs,
      resolvers,
    });

    await server.start();

    // Gateway passes user headers (X-User-ID, X-User-Role) after auth middleware
    app.use(
      "/graphql",
      expressMiddleware(server, {
        context: async ({ req }) => {
          return {
            userId: req.headers["x-user-id"] as string | undefined,
            userRole: req.headers["x-user-role"] as string | undefined,
          };
        },
      }),
    );

    app.listen(PORT, () => {
      console.log(`Core Service running on port ${PORT}`);
      console.log(`GraphQL endpoint available at /graphql`);
    });
  } catch (error) {
    console.error("Failed to start Core Service:", error);
    process.exit(1);
  }
}

start();
