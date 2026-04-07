import jwt from "jsonwebtoken";
import { JWTPayload, TokenPair, UserRole } from "@edulibrary/shared";

// Read secrets lazily to ensure dotenv has loaded
function getAccessSecret(): string {
  return process.env.JWT_ACCESS_SECRET || "access-secret-dev";
}

function getRefreshSecret(): string {
  return process.env.JWT_REFRESH_SECRET || "refresh-secret-dev";
}

const ACCESS_TOKEN_EXPIRY = "15m"; // 15 minutes
const REFRESH_TOKEN_EXPIRY = "7d"; // 7 days

export interface TokenPayload {
  userId: string;
  email: string;
  role: UserRole;
}

export class JWTService {
  /**
   * Generate access and refresh token pair
   * Demonstrates: JWT token-based authentication
   */
  static generateTokenPair(payload: TokenPayload): TokenPair {
    const accessToken = jwt.sign(payload, getAccessSecret(), {
      expiresIn: ACCESS_TOKEN_EXPIRY,
      issuer: "edulibrary-auth",
      audience: "edulibrary-services",
    });

    const refreshToken = jwt.sign(
      { userId: payload.userId },
      getRefreshSecret(),
      {
        expiresIn: REFRESH_TOKEN_EXPIRY,
        issuer: "edulibrary-auth",
        audience: "edulibrary-services",
      },
    );

    return { accessToken, refreshToken };
  }

  /**
   * Verify and decode access token
   */
  static verifyAccessToken(token: string): JWTPayload {
    try {
      const decoded = jwt.verify(token, getAccessSecret(), {
        issuer: "edulibrary-auth",
        audience: "edulibrary-services",
      }) as JWTPayload;
      return decoded;
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new Error("ACCESS_TOKEN_EXPIRED");
      } else if (error instanceof jwt.JsonWebTokenError) {
        throw new Error("INVALID_ACCESS_TOKEN");
      }
      throw error;
    }
  }

  /**
   * Verify and decode refresh token
   */
  static verifyRefreshToken(token: string): { userId: string } {
    try {
      const decoded = jwt.verify(token, getRefreshSecret(), {
        issuer: "edulibrary-auth",
        audience: "edulibrary-services",
      }) as { userId: string };
      return decoded;
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new Error("REFRESH_TOKEN_EXPIRED");
      } else if (error instanceof jwt.JsonWebTokenError) {
        throw new Error("INVALID_REFRESH_TOKEN");
      }
      throw error;
    }
  }

  /**
   * Decode token without verification (for debugging)
   */
  static decodeToken(token: string): JWTPayload | null {
    try {
      return jwt.decode(token) as JWTPayload;
    } catch {
      return null;
    }
  }

  /**
   * Get token expiry time
   */
  static getTokenExpiry(token: string): Date | null {
    const decoded = this.decodeToken(token);
    if (!decoded || !decoded.exp) return null;
    return new Date(decoded.exp * 1000);
  }
}
