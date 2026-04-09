/**
 * API Gateway Entry Point
 * Demonstrates: API Gateway pattern
 *
 * Central entry point that handles:
 * - Request routing to microservices
 * - Authentication/Authorization
 * - Rate limiting & throttling
 * - CSRF protection
 * - Request/Response transformation
 * - Logging & monitoring
 */

import { config } from "dotenv";
import { join } from "path";

// Load .env from project root (1 level up from gateway)
config({ path: join(process.cwd(), "..", ".env") });

import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import cookieParser from "cookie-parser";
import {
  createProxyMiddleware,
  Options as ProxyOptions,
} from "http-proxy-middleware";
import winston from "winston";

import {
  createRateLimiter,
  authRateLimiter,
} from "./middleware/rateLimiter.js";
import { createConcurrencyThrottler } from "./middleware/throttler.js";
import { csrfProtection, csrfTokenEndpoint } from "./middleware/csrf.js";
import {
  authenticate,
  optionalAuth,
  AuthenticatedRequest,
} from "./middleware/auth.js";

// Configuration
const PORT = process.env.GATEWAY_PORT ?? 3000;
const AUTH_SERVICE_URL =
  process.env.AUTH_SERVICE_URL ?? "http://localhost:3001";
const CORE_SERVICE_URL =
  process.env.CORE_SERVICE_URL ?? "http://localhost:3002";
const CHAT_SERVICE_URL =
  process.env.CHAT_SERVICE_URL ?? "http://localhost:3003";

// Logger setup
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL ?? "info",
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json(),
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple(),
      ),
    }),
  ],
});

// Initialize Express app
const app = express();

// ============================================
// MIDDLEWARE SETUP
// ============================================

// Security headers (Helmet)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "https:"],
      },
    },
    crossOriginEmbedderPolicy: false,
  }),
);

// CORS configuration
app.use(
  cors({
    origin: process.env.ALLOWED_ORIGINS?.split(",") ?? [
      "http://localhost:5173",
    ],
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-CSRF-Token",
      "X-Idempotency-Key",
    ],
  }),
);

// Body parsing - IMPORTANT: Skip for proxied routes, proxy needs raw body stream
app.use((req: Request, res: Response, next: NextFunction) => {
  // Skip body parsing for proxied API routes - proxy needs raw body
  if (req.path.startsWith("/api/") || req.path.startsWith("/graphql")) {
    return next();
  }
  express.json({ limit: "10mb" })(req, res, next);
});
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.path.startsWith("/api/") || req.path.startsWith("/graphql")) {
    return next();
  }
  express.urlencoded({ extended: true })(req, res, next);
});
app.use(cookieParser());

// Compression
app.use(compression());

// Request logging
app.use((req: Request, _res: Response, next: NextFunction) => {
  logger.info(`${req.method} ${req.path}`, {
    ip: req.ip,
    userAgent: req.headers["user-agent"],
  });
  next();
});

// Global rate limiting
app.use(
  createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 1000,
    message: "Too many requests from this IP",
  }),
);

// CSRF protection (after cookie parser)
app.use(
  csrfProtection({
    ignorePaths: [
      "/api/auth/login",
      "/api/auth/register",
      "/api/auth/oauth",
      "/api/webhooks",
      "/health",
      "/api/upload", // multipart PDF upload — browser origin protection applies
    ],
  }),
);

// ============================================
// HEALTH CHECK
// ============================================

app.get("/health", (_req: Request, res: Response) => {
  res.json({
    status: "healthy",
    timestamp: new Date().toISOString(),
    services: {
      gateway: "up",
    },
  });
});

// CSRF token endpoint
app.get("/api/csrf-token", csrfTokenEndpoint);

// ============================================
// SERVICE PROXIES
// ============================================

// Proxy configuration helper
function createServiceProxy(
  target: string,
  pathRewrite?: Record<string, string>,
): ReturnType<typeof createProxyMiddleware> {
  const options: ProxyOptions = {
    target,
    changeOrigin: true,
    ...(pathRewrite ? { pathRewrite } : {}),
    onProxyReq: (proxyReq: any, req: any) => {
      // Forward authenticated user info
      const authReq = req as AuthenticatedRequest;
      if (authReq.user) {
        proxyReq.setHeader("X-User-ID", authReq.user.userId);
        proxyReq.setHeader("X-User-Email", authReq.user.email);
        proxyReq.setHeader("X-User-Role", authReq.user.role);
      }
    },
    onProxyRes: (proxyRes: any, _req: any, _res: any) => {
      // Log proxy responses
      logger.debug({
        message: "Proxy response",
        statusCode: proxyRes.statusCode,
        target,
      });
    },
    onError: (err: any, _req: any, res: any) => {
      logger.error("Proxy error:", err);
      (res as Response).status(503).json({
        error: "Service unavailable",
        message: "The requested service is temporarily unavailable",
      });
    },
  };

  return createProxyMiddleware(options);
}

// Auth Service Routes (public endpoints with stricter rate limiting)
app.use("/api/auth/login", authRateLimiter);
app.use("/api/auth/register", authRateLimiter);
app.use(
  "/api/auth",
  createServiceProxy(AUTH_SERVICE_URL, { "^/api/auth": "/auth" }),
);

// Core Service Routes (books, users, etc.)
app.use(
  "/api/books",
  optionalAuth,
  createConcurrencyThrottler({ maxConcurrent: 50 }),
  createServiceProxy(CORE_SERVICE_URL, { "^/api/books": "/books" }),
);

app.use(
  "/api/users",
  authenticate,
  createServiceProxy(CORE_SERVICE_URL, { "^/api/users": "/users" }),
);

app.use(
  "/api/borrow",
  authenticate,
  createConcurrencyThrottler({ maxConcurrent: 20 }), // Limit concurrent borrows
  createServiceProxy(CORE_SERVICE_URL, { "^/api/borrow": "/borrow" }),
);

// GraphQL endpoint
app.use("/graphql", optionalAuth, createServiceProxy(CORE_SERVICE_URL));

// PDF Upload endpoint — authenticated, multipart passthrough
// Must skip body parsing (raw stream passed directly to core service)
app.use(
  "/api/upload",
  authenticate,
  createServiceProxy(CORE_SERVICE_URL, { "^/api/upload": "/upload" }),
);

// Serve uploaded PDFs (read-only, optional auth for access control)
app.use(
  "/uploads",
  optionalAuth,
  createServiceProxy(CORE_SERVICE_URL),
);

// Chat Service Routes
app.use(
  "/api/chat",
  authenticate,
  createServiceProxy(CHAT_SERVICE_URL, { "^/api/chat": "/chat" }),
);

// Webhook endpoints (no CSRF, different auth)
app.use(
  "/api/webhooks",
  createServiceProxy(CORE_SERVICE_URL, { "^/api/webhooks": "/webhooks" }),
);

// ============================================
// ERROR HANDLING
// ============================================

// 404 handler
app.use((_req: Request, res: Response) => {
  res.status(404).json({
    error: "Not Found",
    message: "The requested endpoint does not exist",
  });
});

// Global error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  logger.error("Unhandled error:", err);

  res.status(500).json({
    error: "Internal Server Error",
    message:
      process.env.NODE_ENV === "development"
        ? err.message
        : "An unexpected error occurred",
  });
});

// ============================================
// SERVER STARTUP
// ============================================

async function start(): Promise<void> {
  app.listen(PORT, () => {
    logger.info(`API Gateway running on port ${PORT}`);
    logger.info(`Environment: ${process.env.NODE_ENV ?? "development"}`);
  });
}

start().catch((error) => {
  logger.error("Failed to start gateway:", error);
  process.exit(1);
});

export default app;
