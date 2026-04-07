/**
 * CSRF Protection Middleware
 * Demonstrates: CSRF (Cross-Site Request Forgery) protection
 *
 * Uses Double Submit Cookie pattern:
 * 1. Server sets a random CSRF token in a cookie
 * 2. Client must send the same token in a header
 * 3. Attacker can't read cookies from another domain
 */

import { Request, Response, NextFunction } from "express";
import crypto from "crypto";

const CSRF_COOKIE_NAME = "csrf-token";
const CSRF_HEADER_NAME = "x-csrf-token";
const TOKEN_LENGTH = 32;

interface CSRFOptions {
  cookieOptions?: {
    httpOnly?: boolean;
    secure?: boolean;
    sameSite?: "strict" | "lax" | "none";
    maxAge?: number;
  };
  ignoreMethods?: string[];
  ignorePaths?: string[];
}

const defaultOptions: CSRFOptions = {
  cookieOptions: {
    httpOnly: false, // Must be readable by JavaScript
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
  },
  ignoreMethods: ["GET", "HEAD", "OPTIONS"],
  ignorePaths: ["/api/webhooks"], // Webhooks need different auth
};

/**
 * Generate cryptographically secure CSRF token
 */
export function generateCSRFToken(): string {
  return crypto.randomBytes(TOKEN_LENGTH).toString("hex");
}

/**
 * Verify CSRF tokens match using timing-safe comparison
 */
function verifyToken(cookieToken: string, headerToken: string): boolean {
  if (!cookieToken || !headerToken) return false;
  if (cookieToken.length !== headerToken.length) return false;

  // Use timing-safe comparison to prevent timing attacks
  return crypto.timingSafeEqual(
    Buffer.from(cookieToken),
    Buffer.from(headerToken),
  );
}

/**
 * CSRF Protection middleware using Double Submit Cookie pattern
 */
export function csrfProtection(options: CSRFOptions = {}) {
  const opts = {
    ...defaultOptions,
    ...options,
    cookieOptions: {
      ...defaultOptions.cookieOptions,
      ...options.cookieOptions,
    },
  };

  return (req: Request, res: Response, next: NextFunction): void => {
    // Skip CSRF check for safe methods
    if (opts.ignoreMethods?.includes(req.method)) {
      // Ensure token cookie exists for subsequent requests
      ensureCSRFCookie(req, res, opts);
      next();
      return;
    }

    // Skip CSRF check for ignored paths (like webhooks)
    if (opts.ignorePaths?.some((path) => req.path.startsWith(path))) {
      next();
      return;
    }

    // Get tokens from cookie and header
    const cookieToken = req.cookies?.[CSRF_COOKIE_NAME] as string | undefined;
    const headerToken = req.headers[CSRF_HEADER_NAME] as string | undefined;

    // Verify tokens match
    if (
      !cookieToken ||
      !headerToken ||
      !verifyToken(cookieToken, headerToken)
    ) {
      res.status(403).json({
        error: "CSRF validation failed",
        message: "Invalid or missing CSRF token",
      });
      return;
    }

    // Rotate token after successful validation (optional, increases security)
    const newToken = generateCSRFToken();
    res.cookie(CSRF_COOKIE_NAME, newToken, opts.cookieOptions);

    next();
  };
}

/**
 * Ensure CSRF cookie exists, create if missing
 */
function ensureCSRFCookie(
  req: Request,
  res: Response,
  opts: CSRFOptions,
): void {
  if (!req.cookies?.[CSRF_COOKIE_NAME]) {
    const token = generateCSRFToken();
    res.cookie(CSRF_COOKIE_NAME, token, opts.cookieOptions as any);
  }
}

/**
 * Endpoint to get a fresh CSRF token
 * Client should call this on app initialization
 */
export function csrfTokenEndpoint(_req: Request, res: Response): void {
  const token = generateCSRFToken();

  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: 24 * 60 * 60 * 1000,
  });

  res.json({ csrfToken: token });
}

/**
 * Synchronizer Token Pattern (alternative to Double Submit)
 * Stores token in session - more secure but requires session state
 */
export function synchronizerTokenPattern() {
  const tokens = new Map<string, { token: string; createdAt: number }>();
  const TOKEN_TTL = 24 * 60 * 60 * 1000; // 24 hours
  const MAX_TOKENS = 50000; // Prevent unbounded growth

  // Cleanup old tokens periodically with non-blocking iteration
  function cleanupTokens(): void {
    const now = Date.now();
    const entries = Array.from(tokens.entries());
    let index = 0;
    
    function processChunk(): void {
      const chunkSize = 100;
      const end = Math.min(index + chunkSize, entries.length);
      
      while (index < end) {
        const entry = entries[index];
        if (entry) {
          const [sessionId, data] = entry;
          if (now - data.createdAt > TOKEN_TTL) {
            tokens.delete(sessionId);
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
  
  setInterval(cleanupTokens, 60 * 60 * 1000); // Every hour

  return {
    generateToken(sessionId: string): string {
      // Enforce max size to prevent memory leaks
      if (tokens.size >= MAX_TOKENS) {
        const now = Date.now();
        // Evict expired tokens first
        for (const [key, data] of tokens.entries()) {
          if (now - data.createdAt > TOKEN_TTL) {
            tokens.delete(key);
            if (tokens.size < MAX_TOKENS) break;
          }
        }
        // If still full, evict oldest
        if (tokens.size >= MAX_TOKENS) {
          const firstKey = tokens.keys().next().value;
          if (firstKey) tokens.delete(firstKey);
        }
      }
      
      const token = generateCSRFToken();
      tokens.set(sessionId, { token, createdAt: Date.now() });
      return token;
    },

    validateToken(sessionId: string, token: string): boolean {
      const stored = tokens.get(sessionId);
      if (!stored) return false;

      const isValid = verifyToken(stored.token, token);

      // One-time use: delete after validation
      if (isValid) {
        tokens.delete(sessionId);
      }

      return isValid;
    },
  };
}
