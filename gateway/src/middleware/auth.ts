/**
 * Authentication Middleware
 * Demonstrates: JWT authentication
 *
 * Validates JWT tokens and attaches user info to request
 */

import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { JWTPayload, UserRole } from "@edulibrary/shared";

// Read JWT secret lazily to ensure dotenv has loaded
function getJwtSecret(): string {
  return (
    process.env.JWT_ACCESS_SECRET ?? "development-secret-change-in-production"
  );
}

export interface AuthenticatedRequest extends Request {
  user?: JWTPayload;
}

/**
 * Extract JWT token from Authorization header or cookie
 */
function extractToken(req: Request): string | null {
  // Check Authorization header (Bearer token)
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.substring(7);
  }

  // Check cookie as fallback
  const cookieToken = req.cookies?.accessToken as string | undefined;
  if (cookieToken) {
    return cookieToken;
  }

  return null;
}

/**
 * JWT Authentication middleware
 * Verifies token and attaches decoded payload to request
 */
export function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const token = extractToken(req);

  if (!token) {
    res.status(401).json({
      error: "Authentication required",
      message: "No authentication token provided",
    });
    return;
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret()) as JWTPayload;

    // Check if token is expired (jwt.verify does this, but we can add custom logic)
    if (decoded.exp && decoded.exp * 1000 < Date.now()) {
      res.status(401).json({
        error: "Token expired",
        message: "Please login again",
      });
      return;
    }

    (req as AuthenticatedRequest).user = decoded;
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      res.status(401).json({
        error: "Token expired",
        message: "Please login again",
      });
      return;
    }

    if (error instanceof jwt.JsonWebTokenError) {
      res.status(401).json({
        error: "Invalid token",
        message: "Authentication token is invalid",
      });
      return;
    }

    res.status(500).json({
      error: "Authentication error",
      message: "An error occurred during authentication",
    });
  }
}

/**
 * Optional authentication - doesn't fail if no token
 * Useful for endpoints that work differently for auth/unauth users
 */
export function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const token = extractToken(req);

  if (!token) {
    next();
    return;
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret()) as JWTPayload;
    (req as AuthenticatedRequest).user = decoded;
  } catch {
    // Token invalid, but we continue without user
  }

  next();
}

/**
 * Role-based authorization middleware
 * Must be used after authenticate middleware
 */
export function authorize(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const authReq = req as AuthenticatedRequest;
    if (!authReq.user) {
      res.status(401).json({
        error: "Authentication required",
        message: "Please login first",
      });
      return;
    }

    const userPayload = authReq.user as JWTPayload;
    if (!allowedRoles.includes(userPayload.role)) {
      res.status(403).json({
        error: "Forbidden",
        message: "You do not have permission to access this resource",
      });
      return;
    }

    next();
  };
}

/**
 * Resource ownership check middleware
 * Verifies the authenticated user owns the requested resource
 */
export function requireOwnership(
  getResourceOwnerId: (req: Request) => string | Promise<string>,
) {
  return async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    if (!authReq.user) {
      res.status(401).json({
        error: "Authentication required",
        message: "Please login first",
      });
      return;
    }

    try {
      const ownerId = await getResourceOwnerId(req);

      const userPayload = authReq.user as JWTPayload;
      if (
        userPayload.userId !== ownerId &&
        userPayload.role !== UserRole.ADMIN
      ) {
        res.status(403).json({
          error: "Forbidden",
          message: "You do not have permission to access this resource",
        });
        return;
      }

      next();
    } catch (error) {
      res.status(500).json({
        error: "Authorization error",
        message: "Could not verify resource ownership",
      });
    }
  };
}

/**
 * Generate JWT token pair (access + refresh)
 */
export function generateTokens(payload: Omit<JWTPayload, "iat" | "exp">): {
  accessToken: string;
  refreshToken: string;
} {
  const accessToken = jwt.sign(payload, getJwtSecret(), {
    expiresIn: (process.env.JWT_EXPIRES_IN ?? "1h") as any,
  });

  const refreshToken = jwt.sign(
    { ...payload, type: "refresh" },
    getJwtSecret(),
    {
      expiresIn: (process.env.JWT_REFRESH_EXPIRES_IN ?? "7d") as any,
    },
  );

  return { accessToken, refreshToken };
}

/**
 * Verify refresh token and issue new token pair
 */
export function refreshTokens(refreshToken: string): {
  accessToken: string;
  refreshToken: string;
} | null {
  try {
    const decoded = jwt.verify(refreshToken, getJwtSecret()) as JWTPayload & {
      type?: string;
    };

    if (decoded.type !== "refresh") {
      return null;
    }

    // Issue new tokens
    return generateTokens({
      userId: decoded.userId,
      email: decoded.email,
      role: decoded.role,
    });
  } catch {
    return null;
  }
}
