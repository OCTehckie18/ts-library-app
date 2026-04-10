import { config } from "dotenv";
import { join } from "path";

config({ path: join(process.cwd(), "../..", ".env") });

import express, { Request, Response } from "express";
import { createServer } from "http";
import { Server, Socket } from "socket.io";
import mongoose, { Schema, Document } from "mongoose";
import jwt from "jsonwebtoken";
import {
  IChatMessage,
  IChatRoom,
  JWTPayload,
  ApiResponse,
} from "@edulibrary/shared";
import Groq from "groq-sdk";

const groqClient = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});
const GROQ_BOT_ID = "sys_groq_bot";

// ============================================================================
// Configuration
// ============================================================================
const PORT = process.env.CHAT_PORT ?? 3003;
const MONGODB_URI =
  process.env.MONGODB_URI ?? "mongodb://localhost:27017/edulibrary";
const CORE_MONGO_URI =
  process.env.CORE_MONGO_URI ?? "mongodb://localhost:27017/edulibrary_core";

// Read JWT secret lazily to ensure dotenv has loaded
function getJwtAccessSecret(): string {
  return process.env.JWT_ACCESS_SECRET ?? "your-secret-key";
}

// ============================================================================
// Mongoose Models
// ============================================================================

// ChatMessage Model
export interface IBookMentionEmbed {
  bookId: string;
  bookMongoId: string;
  title: string;
  author: string;
  category: string;
  pdfUrl?: string;
}

// IChatMessage from shared doesn't include group-chat fields — extend locally
export interface IChatMessageDocument
  extends Omit<IChatMessage, "_id">, Document {
  roomId?: string;
  bookMention?: IBookMentionEmbed | null;
}

const chatMessageSchema = new Schema<IChatMessageDocument>(
  {
    senderId: { type: String, required: true, index: true },
    receiverId: { type: String, required: true, index: true },
    content: { type: String, required: true, maxlength: 5000 },
    messageType: {
      type: String,
      enum: ["text", "book_recommendation", "system"],
      default: "text",
      required: true,
    },
    bookId: {
      type: String,
      required: function (this: IChatMessageDocument) {
        return this.messageType === "book_recommendation";
      },
    },
    // roomId for group chats
    roomId: { type: String, index: true },
    // Embedded book mention card (populated from @LIB-XXXX)
    bookMention: {
      type: {
        bookId: String,
        bookMongoId: String,
        title: String,
        author: String,
        category: String,
        pdfUrl: String,
      },
      default: null,
    },
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

chatMessageSchema.index({ senderId: 1, receiverId: 1, createdAt: -1 });
chatMessageSchema.index({ receiverId: 1, readAt: 1 });
chatMessageSchema.index({ roomId: 1, createdAt: -1 });

const ChatMessage = mongoose.model<IChatMessageDocument>(
  "ChatMessage",
  chatMessageSchema,
);

// ChatRoom Model
export interface IChatRoomDocument extends Omit<IChatRoom, "_id">, Document {}

const chatRoomSchema = new Schema<IChatRoomDocument>(
  {
    participants: {
      type: [String],
      required: true,
      validate: {
        validator: (v: string[]) => v.length === 2,
        message: "A chat room must have exactly 2 participants",
      },
    },
    lastMessage: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true },
);

chatRoomSchema.index({ participants: 1 }, { unique: true });

interface IChatRoomModel extends mongoose.Model<IChatRoomDocument> {
  findOrCreateRoom(
    participant1: string,
    participant2: string,
  ): Promise<IChatRoomDocument>;
  updateLastMessage(
    roomId: string,
    message: Partial<IChatMessage>,
  ): Promise<void>;
}

chatRoomSchema.statics.findOrCreateRoom = async function (
  participant1: string,
  participant2: string,
): Promise<IChatRoomDocument> {
  const participants = [participant1, participant2].sort() as [string, string];
  let room = await this.findOne({
    participants: { $all: participants, $size: 2 },
  });
  if (!room) {
    room = await this.create({ participants });
  }
  return room;
};

chatRoomSchema.statics.updateLastMessage = async function (
  roomId: string,
  message: Partial<IChatMessage>,
): Promise<void> {
  await this.findByIdAndUpdate(roomId, {
    lastMessage: message,
    updatedAt: new Date(),
  });
};

const ChatRoom = mongoose.model<IChatRoomDocument, IChatRoomModel>(
  "ChatRoom",
  chatRoomSchema,
);

// ============================================================================
// Core DB connection (read-only) for @mention book lookups
// ============================================================================
const BOOK_MENTION_REGEX = /@(LIB-[A-Z0-9]{6})/gi;

// Lightweight Book schema — just what we need for mention cards
const coreMongo = mongoose.createConnection(CORE_MONGO_URI);
const MentionBook = coreMongo.model(
  "Book",
  new mongoose.Schema(
    {
      bookId: String,
      title: String,
      author: String,
      category: String,
      pdfUrl: String,
    },
    { collection: "books" }
  )
);

async function resolveBookMention(
  content: string
): Promise<IBookMentionEmbed | null> {
  const match = BOOK_MENTION_REGEX.exec(content);
  BOOK_MENTION_REGEX.lastIndex = 0; // reset stateful regex
  if (!match) return null;
  const bookId = match[1];
  try {
    const book = await MentionBook.findOne({ bookId }).lean();
    if (!book) return null;
    const result: IBookMentionEmbed = {
      bookId: book.bookId as string,
      bookMongoId: (book as any)._id.toString(),
      title: book.title as string,
      author: book.author as string,
      category: book.category as string,
    };
    // Only set pdfUrl when it actually exists (satisfies exactOptionalPropertyTypes)
    const rawPdfUrl = book.pdfUrl as string | undefined;
    if (rawPdfUrl) result.pdfUrl = rawPdfUrl;
    return result;
  } catch {
    return null;
  }
}

// ============================================================================
// Socket Authentication Middleware
// ============================================================================
interface AuthenticatedSocket extends Socket {
  user: JWTPayload;
}

function socketAuthMiddleware(
  socket: Socket,
  next: (err?: Error) => void,
): void {
    console.log("Chat Socket Auth: Checking token...");
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.replace("Bearer ", "");

    if (!token) {
      console.log("Chat Socket Auth: No token provided");
      return next(new Error("Authentication token required"));
    }

    try {
      const decoded = jwt.verify(token, getJwtAccessSecret()) as JWTPayload;
      console.log("Chat Socket Auth: Success for user", decoded.userId);
      (socket as AuthenticatedSocket).user = decoded;
      next();
    } catch (error: any) {
      console.log("Chat Socket Auth: Validation failed:", error.message);
      if (error instanceof jwt.TokenExpiredError) {
        return next(new Error("Token expired"));
      }
      if (error instanceof jwt.JsonWebTokenError) {
        return next(new Error("Invalid token"));
      }
      return next(new Error("Authentication failed"));
    }
}

// ============================================================================
// Rate Limiting (Backpressure)
// ============================================================================
const userMessageCounts = new Map<
  string,
  { count: number; resetTime: number }
>();
const RATE_LIMIT = 10; // messages per second
const RATE_WINDOW = 1000; // 1 second
const MAX_TRACKED_USERS = 10000; // Prevent unbounded growth

function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  const userData = userMessageCounts.get(userId);

  if (!userData || now > userData.resetTime) {
    // Enforce max size to prevent memory leaks
    if (userMessageCounts.size >= MAX_TRACKED_USERS && !userData) {
      // Evict oldest expired entries first
      for (const [key, data] of userMessageCounts.entries()) {
        if (now > data.resetTime) {
          userMessageCounts.delete(key);
          if (userMessageCounts.size < MAX_TRACKED_USERS) break;
        }
      }
    }
    userMessageCounts.set(userId, { count: 1, resetTime: now + RATE_WINDOW });
    return true;
  }

  if (userData.count >= RATE_LIMIT) {
    return false;
  }

  userData.count++;
  return true;
}

// Clean up rate limit map periodically with non-blocking iteration
function cleanupRateLimitMap(): void {
  const now = Date.now();
  const entries = Array.from(userMessageCounts.entries());
  let index = 0;

  function processChunk(): void {
    const chunkSize = 100;
    const end = Math.min(index + chunkSize, entries.length);

    while (index < end) {
      const entry = entries[index];
      if (entry) {
        const [userId, data] = entry;
        if (now > data.resetTime) {
          userMessageCounts.delete(userId);
        }
      }
      index++;
    }

    if (index < entries.length) {
      setImmediate(processChunk);
    }
  }

  processChunk();
}

setInterval(cleanupRateLimitMap, 60000);

// ============================================================================
// Socket Event Handlers
// ============================================================================
interface JoinRoomPayload {
  participantId?: string;  // DM
  roomId?: string;         // group room (general, help, teachers, etc.)
}

interface SendMessagePayload {
  roomId: string;
  content: string;
  messageType: "text" | "book_recommendation";
  bookId?: string;
}

interface TypingPayload {
  roomId: string;
  isTyping: boolean;
}

interface MarkReadPayload {
  roomId: string;
  messageIds: string[];
}

function registerChatHandlers(io: Server, socket: AuthenticatedSocket): void {
  const userId = socket.user.userId;

  // Join a chat room (DM or group)
  socket.on(
    "join_room",
    async (
      payload: JoinRoomPayload,
      callback?: (response: {
        success: boolean;
        roomId?: string;
        error?: string;
      }) => void,
    ) => {
      try {
        // Group room — just join the named room directly
        if (payload.roomId && !payload.participantId) {
          await socket.join(payload.roomId);
          socket
            .to(payload.roomId)
            .emit("user_joined", {
              userId,
              roomId: payload.roomId,
              timestamp: new Date(),
            });
          callback?.({ success: true, roomId: payload.roomId });
          return;
        }

        // DM room
        const { participantId } = payload;
        if (!participantId) {
          callback?.({
            success: false,
            error: "participantId or roomId required",
          });
          return;
        }
        if (participantId === userId) {
          callback?.({
            success: false,
            error: "Cannot create room with yourself",
          });
          return;
        }

        const room = await ChatRoom.findOrCreateRoom(userId, participantId);
        const roomId = room._id.toString();

        await socket.join(roomId);
        console.log(`User ${userId} joined DM room ${roomId}`);

        socket
          .to(roomId)
          .emit("user_joined", { userId, roomId, timestamp: new Date() });
        callback?.({ success: true, roomId });
      } catch (error) {
        console.error("Error joining room:", error);
        callback?.({ success: false, error: "Failed to join room" });
      }
    },
  );

  // Leave a chat room
  socket.on(
    "leave_room",
    async (
      roomId: string,
      callback?: (response: { success: boolean; error?: string }) => void,
    ) => {
      try {
        if (!roomId) {
          callback?.({ success: false, error: "Room ID required" });
          return;
        }

        await socket.leave(roomId);
        console.log(`User ${userId} left room ${roomId}`);

        socket
          .to(roomId)
          .emit("user_left", { userId, roomId, timestamp: new Date() });
        callback?.({ success: true });
      } catch (error) {
        console.error("Error leaving room:", error);
        callback?.({ success: false, error: "Failed to leave room" });
      }
    },
  );

  // Send a message (DM or group, with @bookID mention resolution)
  socket.on(
    "send_message",
    async (
      payload: SendMessagePayload,
      callback?: (response: {
        success: boolean;
        message?: Partial<IChatMessage>;
        error?: string;
      }) => void,
    ) => {
      try {
        const { roomId, content, messageType, bookId } = payload;

        if (!roomId || !content) {
          callback?.({ success: false, error: "Room ID and content required" });
          return;
        }

        if (messageType === "book_recommendation" && !bookId) {
          callback?.({
            success: false,
            error: "Book ID required for book recommendations",
          });
          return;
        }

        // Check rate limit (backpressure)
        if (!checkRateLimit(userId)) {
          callback?.({
            success: false,
            error: "Rate limit exceeded. Max 10 messages per second.",
          });
          return;
        }

        // ── Determine if this is a group room or DM ───────────────────────
        const isGroupRoom = !mongoose.Types.ObjectId.isValid(roomId);

        let receiverId: string;
        let room: any = null;

        if (isGroupRoom) {
          // Group rooms use the roomId string directly (e.g. "general")
          receiverId = roomId;
        } else {
          room = await ChatRoom.findById(roomId);
          if (!room) {
            callback?.({ success: false, error: "Room not found" });
            return;
          }
          if (!room.participants.includes(userId)) {
            callback?.({
              success: false,
              error: "Not a participant of this room",
            });
            return;
          }
          receiverId = room.participants.find((p: string) => p !== userId)!;
        }

        // ── Resolve @bookID mention ───────────────────────────────────────
        const bookMention = await resolveBookMention(content);

        const message = await ChatMessage.create({
          senderId: userId,
          receiverId,
          content,
          messageType: messageType || "text",
          bookId,
          roomId,
          bookMention: bookMention ?? undefined,
        });

        if (!isGroupRoom && room) {
          const updateData: any = {
            _id: message._id.toString(),
            senderId: message.senderId,
            receiverId: message.receiverId,
            content: message.content,
            messageType: message.messageType,
            createdAt: message.createdAt,
          };
          if (message.bookId) updateData.bookId = message.bookId;
          await ChatRoom.updateLastMessage(roomId, updateData);
        }

        const messageData: any = {
          _id: message._id.toString(),
          senderId: message.senderId,
          receiverId: message.receiverId,
          content: message.content,
          messageType: message.messageType,
          createdAt: message.createdAt,
          roomId,
        };
        if (message.bookId) messageData.bookId = message.bookId;
        if (bookMention) messageData.bookMention = bookMention;

        io.to(roomId).emit("new_message", messageData);
        console.log(`Message sent in room ${roomId} by ${userId}`);
        callback?.({ success: true, message: messageData });

        // ── Groq Meta AI interception ────────────────────────────────────
        const isGroqMentioned = content.toLowerCase().includes("@groq");
        if (isGroqMentioned) {
          const prompt = content.replace(/@groq/ig, "").trim();
          
          (async () => {
            try {
              // Emit typing indicator for the bot
              io.to(roomId).emit("user_typing", { userId: GROQ_BOT_ID, roomId, isTyping: true, timestamp: new Date() });

              const chatCompletion = await groqClient.chat.completions.create({
                messages: [
                  { role: 'system', content: 'You are Groq, an AI assistant in this e-Library chat app. Provide helpful, concise answers about books, reading, or any topic. You behave similarly to Meta AI on WhatsApp.' },
                  { role: 'user', content: prompt || "Hello!" }
                ],
                model: 'llama-3.1-8b-instant',
              });
              
              const replyContent = chatCompletion.choices[0]?.message?.content || "I couldn't process that.";
              
              const botMessage = await ChatMessage.create({
                senderId: GROQ_BOT_ID,
                receiverId: roomId,
                content: replyContent,
                messageType: "text",
                roomId,
              });

              if (!isGroupRoom && room) {
                await ChatRoom.updateLastMessage(roomId, {
                  _id: botMessage._id.toString(),
                  senderId: botMessage.senderId,
                  receiverId: botMessage.receiverId,
                  content: botMessage.content,
                  messageType: botMessage.messageType,
                  createdAt: botMessage.createdAt,
                });
              }

              const botMessageData = {
                _id: botMessage._id.toString(),
                senderId: botMessage.senderId,
                receiverId: botMessage.receiverId,
                content: botMessage.content,
                messageType: botMessage.messageType,
                createdAt: botMessage.createdAt,
                roomId,
              };

              io.to(roomId).emit("user_typing", { userId: GROQ_BOT_ID, roomId, isTyping: false, timestamp: new Date() });
              io.to(roomId).emit("new_message", botMessageData);
            } catch (error) {
              console.error("Groq API error:", error);
              io.to(roomId).emit("user_typing", { userId: GROQ_BOT_ID, roomId, isTyping: false, timestamp: new Date() });
            }
          })();
        }
      } catch (error) {
        console.error("Error sending message:", error);
        callback?.({ success: false, error: "Failed to send message" });
      }
    },
  );

  // Typing indicator
  socket.on("typing", (payload: TypingPayload) => {
    const { roomId, isTyping } = payload;
    if (!roomId) return;
    socket
      .to(roomId)
      .emit("user_typing", { userId, roomId, isTyping, timestamp: new Date() });
  });

  // Mark messages as read
  socket.on(
    "mark_read",
    async (
      payload: MarkReadPayload,
      callback?: (response: {
        success: boolean;
        count?: number;
        error?: string;
      }) => void,
    ) => {
      try {
        const { roomId, messageIds } = payload;

        if (!roomId || !messageIds || messageIds.length === 0) {
          callback?.({
            success: false,
            error: "Room ID and message IDs required",
          });
          return;
        }

        const result = await ChatMessage.updateMany(
          { _id: { $in: messageIds }, receiverId: userId, readAt: null },
          { readAt: new Date() },
        );

        socket.to(roomId).emit("messages_read", {
          roomId,
          messageIds,
          readBy: userId,
          readAt: new Date(),
        });

        callback?.({ success: true, count: result.modifiedCount });
      } catch (error) {
        console.error("Error marking messages as read:", error);
        callback?.({
          success: false,
          error: "Failed to mark messages as read",
        });
      }
    },
  );

  // Handle disconnect
  socket.on("disconnect", () => {
    const rooms = Array.from(socket.rooms).filter((r) => r !== socket.id);
    rooms.forEach((roomId) => {
      socket.to(roomId).emit("user_offline", { userId, timestamp: new Date() });
    });
    console.log(`User ${userId} disconnected from chat`);
  });
}

// ============================================================================
// Express App Setup
// ============================================================================
const app = express();
app.use(express.json());


const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: process.env.ALLOWED_ORIGINS?.split(",") ?? [
      "http://localhost:5173",
    ],
    methods: ["GET", "POST"],
  },
});

// Health check endpoint
app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "healthy", service: "chat" });
});

// REST endpoint: Get chat history
app.get("/chat/rooms/:roomId/messages", async (req: Request, res: Response) => {
  try {
    // Verify JWT from Authorization header
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      const response: ApiResponse<null> = {
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication token required",
        },
      };
      res.status(401).json(response);
      return;
    }

    const token = authHeader.replace("Bearer ", "");
    let decoded: JWTPayload;
    try {
      decoded = jwt.verify(token, getJwtAccessSecret()) as JWTPayload;
    } catch {
      const response: ApiResponse<null> = {
        success: false,
        error: { code: "UNAUTHORIZED", message: "Invalid or expired token" },
      };
      res.status(401).json(response);
      return;
    }

    const { roomId } = req.params;
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || 50, 100);
    const skip = (page - 1) * limit;

    const isGroupRoom = !mongoose.Types.ObjectId.isValid(roomId || "");
    let query: any;

    if (isGroupRoom) {
      query = { roomId };
    } else {
      // Verify user is participant
      const room = await ChatRoom.findById(roomId);
      if (!room) {
        return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Room not found" } } as any);
      }

      if (!room.participants.includes(decoded.userId)) {
        return res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "Not a participant of this room" } } as any);
      }

      const [participant1, participant2] = room.participants;
      query = {
        $or: [
          { roomId },
          { senderId: participant1, receiverId: participant2 },
          { senderId: participant2, receiverId: participant1 },
        ],
      };
    }

    const messages = await ChatMessage.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const total = await ChatMessage.countDocuments(query);

    const response: ApiResponse<IChatMessage[]> = {
      success: true,
      data: messages.map((m) => ({
        _id: m._id.toString(),
        senderId: m.senderId,
        receiverId: m.receiverId,
        content: m.content,
        messageType: m.messageType,
        ...(m.bookId && { bookId: m.bookId }),
        createdAt: m.createdAt,
        ...(m.readAt && { readAt: m.readAt }),
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };

    res.json(response);
  } catch (error) {
    console.error("Error fetching chat history:", error);
    const response: ApiResponse<null> = {
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "Failed to fetch chat history",
      },
    };
    res.status(500).json(response);
  }
});

// ============================================================================
// Server Startup
// ============================================================================
async function start(): Promise<void> {
  try {
    // Connect to MongoDB
    await mongoose.connect(MONGODB_URI);
    console.log("Connected to MongoDB");

    // Apply authentication middleware
    io.use(socketAuthMiddleware);

    // Register socket handlers
    io.on("connection", (socket) => {
      console.log(`User connected to chat: ${socket.id}`);
      registerChatHandlers(io, socket as AuthenticatedSocket);
    });

    httpServer.listen(PORT, () => {
      console.log(`Chat Service (Socket.IO) running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start Chat Service:", error);
    process.exit(1);
  }
}

start();
