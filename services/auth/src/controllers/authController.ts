import { Request, Response } from "express";
import { User } from "../models/User.js";
import { JWTService } from "../services/jwtService.js";
import { UserRole } from "@edulibrary/shared";

/**
 * Authentication Controllers
 * Demonstrates: User registration, login, token refresh
 */

// Simple in-memory user cache with TTL
const userCache = new Map<string, { user: any; expiresAt: number }>();
const USER_CACHE_TTL = 60000; // 60 seconds
const MAX_CACHED_USERS = 1000;

function getCachedUser(userId: string): any | null {
  const cached = userCache.get(userId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.user;
  }
  if (cached) {
    userCache.delete(userId); // Expired, clean up
  }
  return null;
}

function cacheUser(userId: string, user: any): void {
  // Enforce max size
  if (userCache.size >= MAX_CACHED_USERS) {
    const now = Date.now();
    // Evict expired entries first
    for (const [key, data] of userCache.entries()) {
      if (data.expiresAt <= now) {
        userCache.delete(key);
        if (userCache.size < MAX_CACHED_USERS) break;
      }
    }
    // If still full, evict oldest
    if (userCache.size >= MAX_CACHED_USERS) {
      const firstKey = userCache.keys().next().value;
      if (firstKey) userCache.delete(firstKey);
    }
  }
  userCache.set(userId, { user, expiresAt: Date.now() + USER_CACHE_TTL });
}



export class AuthController {
  /**
   * Register a new user with email/password
   * POST /auth/register
   */
  static async register(req: Request, res: Response): Promise<any> {
    try {
      const { email, password, firstName, lastName, role, department } =
        req.body;

      // Validate required fields
      if (!email || !password || !firstName || !lastName) {
        return res.status(400).json({
          success: false,
          error: {
            code: "MISSING_FIELDS",
            message: "Email, password, first name, and last name are required",
          },
        });
      }

      // Check if user already exists
      const existingUser = await User.findOne({ email });
      if (existingUser) {
        return res.status(409).json({
          success: false,
          error: {
            code: "USER_EXISTS",
            message: "User with this email already exists",
          },
        });
      }

      // Create new user
      const user = await User.create({
        email,
        passwordHash: password, // Will be hashed by pre-save hook
        firstName,
        lastName,
        role: role || UserRole.STUDENT,
        department,
        isActive: true,
      });

      // Generate tokens
      const tokens = JWTService.generateTokenPair({
        userId: user._id.toString(),
        email: user.email,
        role: user.role,
      });

      res.status(201).json({
        success: true,
        data: {
          user: {
            _id: user._id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            role: user.role,
            department: user.department,
          },
          tokens,
        },
      });
    } catch (error) {
      console.error("Register error:", error);
      res.status(500).json({
        success: false,
        error: {
          code: "REGISTRATION_FAILED",
          message: "Failed to register user",
        },
      });
    }
  }

  /**
   * Login with email/password
   * POST /auth/login
   */
  static async login(req: Request, res: Response): Promise<any> {
    try {
      const { email, password } = req.body;

      if (!email || !password) {
        return res.status(400).json({
          success: false,
          error: {
            code: "MISSING_CREDENTIALS",
            message: "Email and password are required",
          },
        });
      }

      // Find user and include password hash for comparison
      const user = await User.findOne({ email }).select("+passwordHash");

      if (!user) {
        return res.status(401).json({
          success: false,
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Invalid email or password",
          },
        });
      }

      // Check if account is active
      if (!user.isActive) {
        return res.status(403).json({
          success: false,
          error: {
            code: "ACCOUNT_INACTIVE",
            message: "Account is inactive. Please contact support.",
          },
        });
      }

      // Verify password
      const isPasswordValid = await user.comparePassword(password);
      if (!isPasswordValid) {
        return res.status(401).json({
          success: false,
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Invalid email or password",
          },
        });
      }

      // Generate tokens
      const tokens = JWTService.generateTokenPair({
        userId: user._id.toString(),
        email: user.email,
        role: user.role,
      });

      res.json({
        success: true,
        data: {
          user: {
            _id: user._id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            role: user.role,
            department: user.department,
            avatar: user.avatar,
          },
          tokens,
        },
      });
    } catch (error) {
      console.error("Login error:", error);
      res.status(500).json({
        success: false,
        error: {
          code: "LOGIN_FAILED",
          message: "Failed to login",
        },
      });
    }
  }

  /**
   * Refresh access token using refresh token
   * POST /auth/refresh
   */
  static async refreshToken(req: Request, res: Response): Promise<any> {
    try {
      const { refreshToken } = req.body;

      if (!refreshToken) {
        return res.status(400).json({
          success: false,
          error: {
            code: "MISSING_TOKEN",
            message: "Refresh token is required",
          },
        });
      }

      // Verify refresh token
      let payload;
      try {
        payload = JWTService.verifyRefreshToken(refreshToken);
      } catch (error) {
        return res.status(401).json({
          success: false,
          error: {
            code: "INVALID_TOKEN",
            message:
              error instanceof Error ? error.message : "Invalid refresh token",
          },
        });
      }

      // Get user from cache or database
      let user = getCachedUser(payload.userId);
      if (!user) {
        user = await User.findById(payload.userId);
        if (user) cacheUser(payload.userId, user);
      }
      
      if (!user || !user.isActive) {
        return res.status(401).json({
          success: false,
          error: {
            code: "USER_NOT_FOUND",
            message: "User not found or inactive",
          },
        });
      }

      // Generate new token pair
      const tokens = JWTService.generateTokenPair({
        userId: user._id.toString(),
        email: user.email,
        role: user.role,
      });

      res.json({
        success: true,
        data: { tokens },
      });
    } catch (error) {
      console.error("Refresh token error:", error);
      res.status(500).json({
        success: false,
        error: {
          code: "REFRESH_FAILED",
          message: "Failed to refresh token",
        },
      });
    }
  }

  /**
   * Get current user profile
   * GET /auth/me
   */
  static async getCurrentUser(req: Request, res: Response): Promise<any> {
    try {
      // User ID is set by auth middleware
      const userId = (req as any).userId;

      // Try cache first
      let user = getCachedUser(userId);
      if (!user) {
        user = await User.findById(userId);
        if (user) cacheUser(userId, user);
      }
      
      if (!user) {
        return res.status(404).json({
          success: false,
          error: {
            code: "USER_NOT_FOUND",
            message: "User not found",
          },
        });
      }

      res.json({
        success: true,
        data: { user },
      });
    } catch (error) {
      console.error("Get current user error:", error);
      res.status(500).json({
        success: false,
        error: {
          code: "FETCH_FAILED",
          message: "Failed to fetch user",
        },
      });
    }
  }

  /**
   * Get all registered users for WhatsApp-like chat
   * GET /auth/users
   */
  static async getUsers(_req: Request, res: Response): Promise<any> {
    try {
      const users = await User.find({ isActive: true })
        .select("firstName lastName avatar role department email _id")
        .sort({ firstName: 1 });
      
      res.json({
        success: true,
        data: { users },
      });
    } catch (error) {
      console.error("Get users error:", error);
      res.status(500).json({
        success: false,
        error: {
          code: "FETCH_FAILED",
          message: "Failed to fetch users",
        },
      });
    }
  }

  /**
   * Logout (client should discard tokens)
   * POST /auth/logout
   */
  static async logout(_req: Request, res: Response): Promise<any> {
    // In a JWT system, logout is primarily client-side
    // Token blacklisting can be added here if needed (using Redis)
    res.json({
      success: true,
      data: { message: "Logged out successfully" },
    });
  }
}
