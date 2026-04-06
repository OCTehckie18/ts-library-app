import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import { Strategy as GitHubStrategy } from "passport-github2";
import { User, IUserDocument } from "../models/User.js";
import { UserRole } from "@edulibrary/shared";

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || "";
const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID || "";
const GITHUB_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET || "";
const CALLBACK_URL_BASE =
  process.env.CALLBACK_URL_BASE || "http://localhost:3001";

interface OAuthProfile {
  id: string;
  emails?: Array<{ value: string; verified?: boolean }>;
  name?: { givenName?: string; familyName?: string };
  displayName?: string;
  photos?: Array<{ value: string }>;
}

/**
 * Configure Passport OAuth strategies
 * Demonstrates: OAuth 2.0 authentication with Google and GitHub
 */
export function configureOAuth() {
  // Google OAuth Strategy
  if (GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET) {
    passport.use(
      new GoogleStrategy(
        {
          clientID: GOOGLE_CLIENT_ID,
          clientSecret: GOOGLE_CLIENT_SECRET,
          callbackURL: `${CALLBACK_URL_BASE}/auth/google/callback`,
          scope: ["profile", "email"],
        },
        async (
          _accessToken: string,
          _refreshToken: string,
          profile: any,
          done: any,
        ) => {
          try {
            const user = await handleOAuthLogin("google", profile);
            done(null, user);
          } catch (error) {
            done(error as Error);
          }
        },
      ),
    );
  }

  // GitHub OAuth Strategy
  if (GITHUB_CLIENT_ID && GITHUB_CLIENT_SECRET) {
    passport.use(
      new GitHubStrategy(
        {
          clientID: GITHUB_CLIENT_ID,
          clientSecret: GITHUB_CLIENT_SECRET,
          callbackURL: `${CALLBACK_URL_BASE}/auth/github/callback`,
          scope: ["user:email"],
        },
        async (
          _accessToken: string,
          _refreshToken: string,
          profile: any,
          done: any,
        ) => {
          try {
            const user = await handleOAuthLogin("github", profile);
            done(null, user);
          } catch (error) {
            done(error as Error);
          }
        },
      ),
    );
  }

  // Serialize user for session
  passport.serializeUser((user: Express.User, done) => {
    done(null, (user as IUserDocument)._id.toString());
  });

  // Deserialize user from session
  passport.deserializeUser(async (id: string, done) => {
    try {
      const user = await User.findById(id);
      done(null, user);
    } catch (error) {
      done(error);
    }
  });
}

/**
 * Handle OAuth login - find existing user or create new one
 */
async function handleOAuthLogin(
  provider: "google" | "github",
  profile: OAuthProfile,
): Promise<IUserDocument> {
  const oauthId = profile.id;
  const email = profile.emails?.[0]?.value;

  if (!email) {
    throw new Error("No email provided by OAuth provider");
  }

  // Try to find existing user by OAuth ID
  let user = await User.findOne({ oauthProvider: provider, oauthId });

  if (!user) {
    // Try to find by email (user might have registered locally)
    user = await User.findOne({ email });

    if (user) {
      // Link OAuth to existing account
      user.oauthProvider = provider;
      user.oauthId = oauthId;
      await user.save();
    } else {
      // Create new user
      const firstName =
        profile.name?.givenName || profile.displayName?.split(" ")[0] || "User";
      const lastName =
        profile.name?.familyName || profile.displayName?.split(" ")[1] || "";
      const avatar = profile.photos?.[0]?.value;

      user = await User.create({
        email,
        firstName,
        lastName,
        role: UserRole.STUDENT, // Default role
        oauthProvider: provider,
        oauthId,
        avatar,
        isActive: true,
      });
    }
  }

  return user;
}
