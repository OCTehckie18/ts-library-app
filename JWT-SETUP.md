# JWT Secret Keys - Implementation Guide

## 🔑 What Are JWT Secret Keys?

JWT (JSON Web Token) secret keys are used to:

- **Sign** tokens when users log in (create a cryptographic signature)
- **Verify** tokens when users make requests (validate the signature)

You need **two** different secret keys:

1. **JWT_ACCESS_SECRET** - Signs short-lived access tokens (15 minutes)
2. **JWT_REFRESH_SECRET** - Signs long-lived refresh tokens (7 days)

---

## 🎯 How to Generate Strong Secret Keys

### Option 1: Using Node.js (Recommended)

Run this in your terminal:

```bash
node -e "console.log('JWT_ACCESS_SECRET=' + require('crypto').randomBytes(64).toString('hex'))"
node -e "console.log('JWT_REFRESH_SECRET=' + require('crypto').randomBytes(64).toString('hex'))"
```

**Output example:**

```
JWT_ACCESS_SECRET=a1b2c3d4e5f6...128-character-hex-string
JWT_REFRESH_SECRET=f6e5d4c3b2a1...128-character-hex-string
```

### Option 2: Using OpenSSL

```bash
openssl rand -hex 64
```

Run twice to get two different keys.

### Option 3: Using PowerShell (Windows)

```powershell
# Access secret
-join ((65..90) + (97..122) + (48..57) | Get-Random -Count 64 | % {[char]$_})

# Refresh secret
-join ((65..90) + (97..122) + (48..57) | Get-Random -Count 64 | % {[char]$_})
```

### Option 4: Using Online Generator

Visit: https://generate-secret.vercel.app/64

- Click "Generate" twice
- Copy both keys

---

## 📝 Step-by-Step Implementation

### Step 1: Generate Your Keys

Using Node.js (easiest):

```bash
node -e "console.log('JWT_ACCESS_SECRET=' + require('crypto').randomBytes(64).toString('hex'))"
node -e "console.log('JWT_REFRESH_SECRET=' + require('crypto').randomBytes(64).toString('hex'))"
```

**Copy the output!** You'll get something like:

```
JWT_ACCESS_SECRET=8f4a9d2c1e7b6f3a9d2c8e7b1f4a6d3c9e2b7f1a4d6c3e9b2f7a1d4c6e3b9f2a7
JWT_REFRESH_SECRET=3b9f2a7d1c4e6b3f9a2d7c1e4b6f3a9d2c7e1b4f6a3d9c2e7b1f4a6d3c9e2b7f1a
```

### Step 2: Add to Your `.env` File

Open (or create) `.env` in your project root:

```env
# JWT Secrets (REQUIRED - Keep these secret!)
JWT_ACCESS_SECRET=8f4a9d2c1e7b6f3a9d2c8e7b1f4a6d3c9e2b7f1a4d6c3e9b2f7a1d4c6e3b9f2a7
JWT_REFRESH_SECRET=3b9f2a7d1c4e6b3f9a2d7c1e4b6f3a9d2c7e1b4f6a3d9c2e7b1f4a6d3c9e2b7f1a

# MongoDB
MONGODB_URI=mongodb://localhost:27017/edulibrary

# Redis
REDIS_URL=redis://localhost:6379

# Other settings
GATEWAY_PORT=3000
AUTH_PORT=3001
CORE_PORT=3002
CHAT_PORT=3003
AUTH_GRPC_PORT=50051
ALLOWED_ORIGINS=http://localhost:5173
```

### Step 3: Never Commit Secrets to Git

Make sure `.env` is in your `.gitignore`:

```bash
# Check if .env is ignored
cat .gitignore | grep .env
```

If not there, add it:

```bash
echo ".env" >> .gitignore
```

### Step 4: Verify Your Secrets Are Being Used

The auth service reads these secrets from environment variables:

```typescript
// services/auth/src/tokenService.ts
const ACCESS_TOKEN_SECRET = process.env.JWT_ACCESS_SECRET || "fallback-secret";
const REFRESH_TOKEN_SECRET =
  process.env.JWT_REFRESH_SECRET || "fallback-secret";
```

To test, check the auth service logs when it starts. You should see no warnings about using fallback secrets.

---

## 🚀 For Different Environments

### Development (Local)

Use the generated secrets in `.env`

### Production (Railway, Render, etc.)

Add as **environment variables** in your hosting platform:

**Railway:**

1. Go to your service
2. Click "Variables" tab
3. Add:
   - `JWT_ACCESS_SECRET` = your access secret
   - `JWT_REFRESH_SECRET` = your refresh secret

**Vercel (for client - doesn't need JWT secrets):**
Only needed if you add API routes to the client

**Render:**

1. Go to service settings
2. Environment → Add Environment Variable
3. Add both secrets

**Heroku:**

```bash
heroku config:set JWT_ACCESS_SECRET=your-access-secret
heroku config:set JWT_REFRESH_SECRET=your-refresh-secret
```

---

## 🔒 Security Best Practices

### ✅ DO:

- Use **64+ character** random strings
- Use **different secrets** for access and refresh tokens
- Store in **environment variables** (`.env` file)
- Add `.env` to **`.gitignore`**
- **Rotate secrets** if compromised
- Use **separate secrets** for dev/staging/production

### ❌ DON'T:

- Don't use simple strings like "mysecret" or "password123"
- Don't commit secrets to Git
- Don't share secrets publicly
- Don't reuse the same secret for both tokens
- Don't hardcode secrets in your code

---

## 🧪 Testing Your Implementation

### Test 1: Register a User

```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "Test123!",
    "firstName": "Test",
    "lastName": "User"
  }'
```

**Expected response:**

```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "refreshToken": "eyJhbGciOiJIUzI1NiIs..."
}
```

### Test 2: Login

```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "Test123!"
  }'
```

### Test 3: Use Access Token

```bash
curl http://localhost:3000/api/auth/me \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN_HERE"
```

**Expected response:**

```json
{
  "id": "...",
  "email": "test@example.com",
  "firstName": "Test",
  "lastName": "User"
}
```

---

## 🔄 Token Rotation (Advanced)

Your auth service already implements token refresh. Here's how it works:

1. **User logs in** → Receives access token (15 min) + refresh token (7 days)
2. **Access token expires** → Frontend calls `/api/auth/refresh`
3. **Server validates refresh token** → Issues new access token
4. **Refresh token expires** → User must log in again

The refresh endpoint is at: `POST /api/auth/refresh`

---

## 📋 Complete `.env` Template

```env
# ============================================================================
# JWT SECRETS (REQUIRED - Generate with: node -e "console.log(require('crypto').randomBytes(64).toString('hex'))")
# ============================================================================
JWT_ACCESS_SECRET=PASTE_YOUR_64_CHAR_ACCESS_SECRET_HERE
JWT_REFRESH_SECRET=PASTE_YOUR_64_CHAR_REFRESH_SECRET_HERE

# ============================================================================
# DATABASE (REQUIRED)
# ============================================================================
# Local MongoDB
MONGODB_URI=mongodb://localhost:27017/edulibrary

# Or MongoDB Atlas (Production)
# MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/edulibrary

# ============================================================================
# REDIS (REQUIRED)
# ============================================================================
# Local Redis
REDIS_URL=redis://localhost:6379

# Or Upstash/Redis Cloud (Production)
# REDIS_URL=redis://default:password@host:port

# ============================================================================
# OAUTH (OPTIONAL - Only if you want social login)
# ============================================================================
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret
GITHUB_CLIENT_ID=your-github-client-id
GITHUB_CLIENT_SECRET=your-github-client-secret

# ============================================================================
# SERVICE PORTS
# ============================================================================
GATEWAY_PORT=3000
AUTH_PORT=3001
CORE_PORT=3002
CHAT_PORT=3003
AUTH_GRPC_PORT=50051

# ============================================================================
# CORS
# ============================================================================
ALLOWED_ORIGINS=http://localhost:5173,http://localhost:3000
```

---

## ❓ FAQ

**Q: Do I need different secrets for dev and production?**
A: Yes! Generate different secrets for each environment.

**Q: What if I lose my secret key?**
A: All existing tokens become invalid. Generate new secrets and users must log in again.

**Q: How long should the secrets be?**
A: Minimum 32 characters, recommended 64+ characters.

**Q: Can I change the token expiry times?**
A: Yes! Edit `services/auth/src/tokenService.ts`:

```typescript
expiresIn: "15m"; // Change to '1h', '30m', etc.
```

**Q: How do I rotate secrets?**
A:

1. Generate new secrets
2. Update `.env` with new secrets
3. Restart all services
4. All users will need to log in again

---

## 🎯 Quick Command Reference

```bash
# Generate secrets (run this!)
node -e "console.log('JWT_ACCESS_SECRET=' + require('crypto').randomBytes(64).toString('hex'))"
node -e "console.log('JWT_REFRESH_SECRET=' + require('crypto').randomBytes(64).toString('hex'))"

# Check if .env exists
ls -la .env

# Check if .env is in .gitignore
grep ".env" .gitignore

# Test login endpoint
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "test@test.com", "password": "Test123!"}'
```

---

That's it! Generate your secrets, add them to `.env`, and you're good to go! 🚀
