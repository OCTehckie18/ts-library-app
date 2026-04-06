import express from "express";
import cors from "cors";
import { createServer } from "http";
import { Server } from "socket.io";
// import mongoose from "mongoose"; // to be connected when chat persistence is implemented

const PORT = process.env.CHAT_PORT ?? 3003;

const app = express();
app.use(express.json());
app.use(cors());

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: process.env.ALLOWED_ORIGINS?.split(",") ?? ["http://localhost:5173"],
    methods: ["GET", "POST"]
  }
});

app.get("/health", (_req, res) => {
  res.json({ status: "healthy", service: "chat" });
});

io.on("connection", (socket) => {
  console.log(`User connected to chat: ${socket.id}`);
  
  // Real-time implementations and backpressure handling will go here
  
  socket.on("disconnect", () => {
    console.log(`User disconnected from chat: ${socket.id}`);
  });
});

async function start() {
  try {
    httpServer.listen(PORT, () => {
      console.log(`Chat Service (Socket.IO) running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start Chat Service:", error);
    process.exit(1);
  }
}

start();
