import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import { Strategy as GitHubStrategy } from "passport-github2";
import { User, IUserDocument } from "../models/User.js";
import { UserRole } from "@edulibrary/shared";

// Read OAuth config lazily to ensure dotenv has loaded
function getGoogleClientId(): string {
  return process.env.GOOGLE_CLIENT_ID || "";
}
function getGoogleClientSecret(): string {
  return process.env.GOOGLE_CLIENT_SECRET || "";
}
function getGithubClientId(): string {
  return process.env.GITHUB_CLIENT_ID || "";
}
function getGithubClientSecret(): string {
  return process.env.GITHUB_CLIENT_SECRET || "";
}
function getCallbackUrlBase(): string {
  return process.env.CALLBACK_URL_BASE || "http://localhost:3001";
}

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
  const googleClientId = getGoogleClientId();
  const googleClientSecret = getGoogleClientSecret();
  const githubClientId = getGithubClientId();
  const githubClientSecret = getGithubClientSecret();
  const callbackUrlBase = getCallbackUrlBase();

  // Google OAuth Strategy (skip if not configured)
  if (googleClientId && googleClientSecret && googleClientId !== "your-google-client-id") {
    passport.use(
      new GoogleStrategy(
        {
          clientID: googleClientId,
          clientSecret: googleClientSecret,
          callbackURL: `${callbackUrlBase}/auth/google/callback`,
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

  // GitHub OAuth Strategy (skip if not configured)
  if (githubClientId && githubClientSecret && githubClientId !== "your-github-client-id") {
    passport.use(
      new GitHubStrategy(
        {
          clientID: githubClientId,
          clientSecret: githubClientSecret,
          callbackURL: `${callbackUrlBase}/auth/github/callback`,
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
