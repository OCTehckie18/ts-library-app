# Redis & JWT Setup Guide

Complete guide to set up Redis and JWT for the EduLibrary project.

---

## 🔴 Redis Setup

### What is Redis Used For?

In this project, Redis is used for:

- **Rate limiting** - Track API request counts per user/IP
- **Caching** - Store frequently accessed data (books, user info)
- **Session storage** - Store user sessions (if needed)
- **Socket.IO adapter** - Horizontal scaling for chat service

### Option 1: Install Redis Locally (Windows)

#### Method A: Using Windows Subsystem for Linux (WSL) - Recommended

1. **Enable WSL** (if not already):

   ```powershell
   wsl --install
   ```

2. **Install Redis in WSL**:

   ```bash
   sudo apt-get update
   sudo apt-get install redis-server
   ```

3. **Start Redis**:

   ```bash
   sudo service redis-server start
   ```

4. **Test Redis**:

   ```bash
   redis-cli ping
   # Should respond: PONG
   ```

5. **Your connection URL**:
   ```
   REDIS_URL=redis://localhost:6379
   ```

#### Method B: Using Redis for Windows (Unofficial)

1. Download from: https://github.com/tporadowski/redis/releases
2. Extract to `C:\Redis`
3. Run `redis-server.exe`
4. Connection URL: `redis://localhost:6379`

### Option 2: Use Cloud Redis (Recommended for Production)

#### Upstash Redis (Free Tier Available) ⭐ Recommended

1. **Sign up**: https://upstash.com/
2. **Create Redis Database**:
   - Click "Create Database"
   - Choose a region close to you
   - Select "Free" plan
3. **Copy connection URL**:
   - Go to database details
   - Copy the "Redis URL" (starts with `redis://`)
4. **Paste into `.env`**:
   ```env
   REDIS_URL=redis://default:your-password@upstash-host:port
   ```

**Upstash Pros:**

- ✅ Free tier (10,000 commands/day)
- ✅ Global edge network
- ✅ No credit card required
- ✅ REST API available

#### Redis Cloud (by Redis Labs)

1. Sign up: https://redis.com/try-free/
2. Create database (30MB free)
3. Copy connection string
4. Paste into `.env`

#### Railway Redis (If Using Railway for Backend)

1. Go to Railway project
2. Click "New" → "Database" → "Add Redis"
3. Copy connection URL from variables
4. It auto-connects to your services

---

## 🔑 JWT Setup

### What are JWT Secrets?

JWT secrets are used to:

- **Sign** tokens when users log in (create cryptographic signature)
- **Verify** tokens when users make requests (validate signature)

You need **two** secrets:

1. **JWT_ACCESS_SECRET** - For short-lived access tokens (15 min)
2. **JWT_REFRESH_SECRET** - For long-lived refresh tokens (7 days)

### Step 1: Generate Strong Secrets

**Option A: Using Node.js** (Easiest - Recommended)

Run these commands in your terminal:

```bash
node -e "console.log('JWT_ACCESS_SECRET=' + require('crypto').randomBytes(64).toString('hex'))"
node -e "console.log('JWT_REFRESH_SECRET=' + require('crypto').randomBytes(64).toString('hex'))"
```

**Copy the output!** It will look like:

```
JWT_ACCESS_SECRET=8f4a9d2c1e7b6f3a9d2c8e7b1f4a6d3c9e2b7f1a4d6c3e9b2f7a1d4c6e3b9f2a7d1c4e6b3f9a2d7c1e4b6f3a9d2c7e1b4f6a3d9c2e7b1f4a6d3c9e2b7f1a
JWT_REFRESH_SECRET=3b9f2a7d1c4e6b3f9a2d7c1e4b6f3a9d2c7e1b4f6a3d9c2e7b1f4a6d3c9e2b7f1a8f4a9d2c1e7b6f3a9d2c8e7b1f4a6d3c9e2b7f1a4d6c3e9b2f7a1d4c
```

**Option B: Using OpenSSL**

```bash
openssl rand -hex 64
```

Run twice to get two different keys.

**Option C: Using PowerShell**

```powershell
-join ((65..90) + (97..122) + (48..57) | Get-Random -Count 64 | % {[char]$_})
```

Run twice.

**Option D: Online Generator**

Visit: https://generate-secret.vercel.app/64

Click "Generate" twice, copy both secrets.

---

## 📝 Create Your .env File

### Step 2: Create .env in Project Root

Create a file named `.env` in `c:\Users\Omkaar\Desktop\Projects\ts-library-app\`

```env
# ============================================================================
# REDIS (REQUIRED)
# ============================================================================

# Local Redis
REDIS_URL=redis://localhost:6379

# Or Upstash/Cloud Redis (recommended):
# REDIS_URL=redis://default:your-password@your-host:port

# ============================================================================
# JWT SECRETS (REQUIRED - Paste your generated secrets here)
# ============================================================================

JWT_ACCESS_SECRET=PASTE_YOUR_64_CHAR_ACCESS_SECRET_HERE
JWT_REFRESH_SECRET=PASTE_YOUR_64_CHAR_REFRESH_SECRET_HERE

# ============================================================================
# MONGODB (REQUIRED)
# ============================================================================

# Local MongoDB
MONGODB_URI=mongodb://localhost:27017/edulibrary

# Or MongoDB Atlas (recommended for cloud):
# MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/edulibrary

# ============================================================================
# SERVICE PORTS (Optional - defaults shown)
# ============================================================================

GATEWAY_PORT=3000
AUTH_PORT=3001
CORE_PORT=3002
CHAT_PORT=3003
AUTH_GRPC_PORT=50051

# ============================================================================
# CORS (Required for frontend)
# ============================================================================

ALLOWED_ORIGINS=http://localhost:5173,http://localhost:3000

# ============================================================================
# OAUTH (Optional - only if you want social login)
# ============================================================================

# Google OAuth (get from Google Cloud Console)
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret

# GitHub OAuth (get from GitHub Developer Settings)
GITHUB_CLIENT_ID=your-github-client-id
GITHUB_CLIENT_SECRET=your-github-client-secret
```

### Step 3: Create client/.env

Create a file named `.env` in `c:\Users\Omkaar\Desktop\Projects\ts-library-app\client\`

```env
# API Gateway URL
VITE_API_URL=http://localhost:3000

# Chat Service URL
VITE_WS_URL=http://localhost:3003
```

---

## ✅ Verify Your Setup

### Test Redis Connection

**If using local Redis:**

```bash
redis-cli ping
# Should return: PONG
```

**If using Upstash:**

```bash
curl https://your-upstash-host:port/ping -H "Authorization: Bearer your-token"
# Should return: "PONG"
```

### Test JWT Secrets

Start the auth service and check logs:

```bash
cd services/auth
npm run dev
```

Look for:

- ✅ No warnings about missing JWT secrets
- ✅ Service starts successfully on port 3001

### Test Everything Together

1. **Start Redis** (if local):

   ```bash
   # WSL:
   sudo service redis-server start

   # Windows Redis:
   redis-server.exe
   ```

2. **Start all services**:

   ```bash
   npm run dev
   ```

3. **Test registration**:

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

4. **Check Redis is working**:
   ```bash
   redis-cli
   > KEYS *
   # Should show rate limiting keys
   ```

---

## 🔒 Security Best Practices

### For JWT Secrets:

✅ **DO:**

- Use 64+ character random strings
- Use different secrets for access and refresh tokens
- Store in environment variables (`.env`)
- Add `.env` to `.gitignore`
- Use different secrets for dev/staging/production
- Rotate secrets if compromised

❌ **DON'T:**

- Don't use simple strings like "mysecret"
- Don't commit secrets to Git
- Don't share secrets publicly
- Don't reuse the same secret for both tokens
- Don't hardcode secrets in your code

### For Redis:

✅ **DO:**

- Use password authentication (especially for cloud Redis)
- Use TLS/SSL for cloud connections
- Limit network access to trusted IPs
- Monitor connection counts

❌ **DON'T:**

- Don't expose Redis port (6379) publicly
- Don't use default Redis password
- Don't store sensitive data without encryption

---

## 🚀 Production Setup (Cloud)

### Recommended Stack:

1. **Redis**: Upstash (free tier) → https://upstash.com
2. **MongoDB**: MongoDB Atlas (M0 free tier) → https://mongodb.com/atlas
3. **Backend**: Railway.app → https://railway.app
4. **Frontend**: Vercel → https://vercel.com

### Environment Variables in Cloud:

**Railway (Backend Services):**

```
MONGODB_URI=${{MongoDB.MONGO_URL}}
REDIS_URL=${{Redis.REDIS_URL}}
JWT_ACCESS_SECRET=your-secret-here
JWT_REFRESH_SECRET=your-secret-here
```

**Vercel (Frontend):**

```
VITE_API_URL=https://your-backend.railway.app
VITE_WS_URL=https://your-chat.railway.app
```

---

## 📋 Quick Checklist

Before running `npm run dev`:

- [ ] Redis is running (local) OR cloud Redis URL is in `.env`
- [ ] Generated JWT secrets and added to `.env`
- [ ] MongoDB is running OR Atlas URL is in `.env`
- [ ] Created `.env` in project root
- [ ] Created `client/.env` with VITE URLs
- [ ] `.env` is in `.gitignore`
- [ ] Ran `cd shared && npm run build && cd ..`
- [ ] Installed client deps: `cd client && npm install react-router-dom socket.io-client && cd ..`
- [ ] Installed chat deps: `cd services/chat && npm install redis jsonwebtoken @types/jsonwebtoken && cd ../..`

---

## 🐛 Troubleshooting

### "ECONNREFUSED - connect ECONNREFUSED 127.0.0.1:6379"

**Problem:** Redis is not running or connection URL is wrong

**Solution:**

- Local: Start Redis with `sudo service redis-server start` (WSL) or `redis-server.exe` (Windows)
- Cloud: Check your REDIS_URL in `.env`

### "JWT secret not configured"

**Problem:** Missing or invalid JWT secrets

**Solution:**

1. Generate new secrets (see Step 1 above)
2. Make sure they're in `.env` (not `.env.example`)
3. Restart services: `npm run dev`

### "MONGODB connection error"

**Problem:** MongoDB is not running or URI is wrong

**Solution:**

- Local: Start MongoDB with `mongod`
- Cloud: Check connection string in MongoDB Atlas

### "Rate limiter not working"

**Problem:** Redis connection issue

**Solution:**

1. Test Redis: `redis-cli ping`
2. Check REDIS_URL in `.env`
3. Check service logs for connection errors

---

## 📚 Additional Resources

- **Redis Docs**: https://redis.io/docs/
- **JWT.io**: https://jwt.io/ (decode/verify tokens)
- **Upstash Console**: https://console.upstash.com/
- **MongoDB Atlas**: https://www.mongodb.com/cloud/atlas/register

---

That's it! You're now ready to run the application with Redis and JWT configured properly! 🎉

Run: `npm run dev` and open http://localhost:5173
