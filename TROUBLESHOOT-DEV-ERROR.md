# Quick Fix: npm run dev Error

## ❌ Error:

```
npm error Lifecycle script `dev` failed with error:
npm error code 9
```

## 🔍 Most Common Causes:

### 1. MongoDB Not Running ⚠️ (Most Likely)

**Solution:**

**Option A: Install MongoDB Locally (Windows)**

1. Download MongoDB Community Server: https://www.mongodb.com/try/download/community
2. Install with default settings
3. MongoDB should start automatically as a service

**OR use MongoDB Compass** (GUI included with MongoDB):

- Open MongoDB Compass
- Click "Connect" to start local MongoDB

**Option B: Use MongoDB Atlas (Cloud - Free)**

1. Go to https://www.mongodb.com/cloud/atlas/register
2. Create free cluster (M0)
3. Create database user
4. Get connection string
5. Update `.env`:
   ```env
   MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/edulibrary
   ```

### 2. Redis Connection Issues

If you see Redis errors, your Upstash URL might have issues.

**Fix:**
Update `.env` - Remove quotes around REDIS_URL:

```env
# WRONG (has quotes):
REDIS_URL="rediss://default:token@host:6379"

# CORRECT (no quotes):
REDIS_URL=rediss://default:token@host:6379
```

### 3. Missing Dependencies

**Fix:**

```bash
npm install
```

---

## ✅ Step-by-Step Fix:

### Step 1: Start MongoDB

**Check if MongoDB is running:**

```bash
# Open Command Prompt or PowerShell
mongosh
```

If it connects, MongoDB is running! Type `exit` to quit.

If it says "command not found" or "connection refused":

**Install MongoDB:**

1. Download: https://www.mongodb.com/try/download/community
2. Run installer
3. Check "Install MongoDB as a Service"
4. Complete installation

**OR use cloud MongoDB:**

- Sign up at https://mongodb.com/atlas
- Create free cluster
- Get connection string
- Update `.env`

### Step 2: Fix .env File

Open `.env` and ensure NO QUOTES around values:

```env
MONGODB_URI=mongodb://localhost:27017/edulibrary
REDIS_URL=rediss://default:gQAAAAAAAW7WAAIncDE2MGFkNDU5MWNiNDY0NzZkOWJjMDJiNjUyYTBjNzM0NHAxOTM5MTA@still-sculpin-93910.upstash.io:6379
JWT_ACCESS_SECRET=faa9a01b66324f494180e87f721eb0314a5a1a1e6a21eeeabd39a6053b03d7486658971bfbc8406979cad555c01b50249da7242b9af829e550df0c84afc00569
JWT_REFRESH_SECRET=fc34cf18c267e9fbe125ec2be6f2b2e8b25bc60c7c72ad87addf0d6e070f09300aae2a2f15b99ff328712465e641e3ca5606ac5e55a7d8256c924f20b87ea508
GATEWAY_PORT=3000
AUTH_PORT=3001
CORE_PORT=3002
CHAT_PORT=3003
ALLOWED_ORIGINS=http://localhost:5173
```

### Step 3: Install All Dependencies

```bash
npm install
```

### Step 4: Try Starting Again

```bash
npm run dev
```

---

## 🔧 Alternative: Start Services Individually

If `npm run dev` still fails, start services one by one to see which one is causing the issue:

```bash
# Terminal 1 - Gateway
cd gateway
npm run dev

# Terminal 2 - Auth Service
cd services/auth
npm run dev

# Terminal 3 - Core Service
cd services/core
npm run dev

# Terminal 4 - Chat Service
cd services/chat
npm run dev

# Terminal 5 - Client
cd client
npm run dev
```

This will show you exactly which service is failing.

---

## 📋 Checklist Before Running:

- [ ] MongoDB is installed and running
- [ ] Redis URL is in `.env` (no quotes)
- [ ] JWT secrets are in `.env`
- [ ] No quotes around any `.env` values
- [ ] Ran `npm install` in project root
- [ ] Ran `cd shared && npm run build && cd ..`

---

## 🆘 Still Not Working?

Run this diagnostic:

```bash
# Check if MongoDB is accessible
mongosh --eval "db.version()"

# Check Node version (should be 18+)
node --version

# Check if packages are installed
npm list --depth=0
```

Share the output and I can help further!

---

## 💡 Quick MongoDB Setup (5 minutes)

**Easiest way - MongoDB Atlas:**

1. Go to https://mongodb.com/atlas
2. Sign up (free, no credit card)
3. Click "Create" → "Deploy a database"
4. Choose "M0 Free"
5. Create cluster
6. Click "Connect"
7. Add IP: 0.0.0.0/0 (allow from anywhere)
8. Create database user (username/password)
9. Click "Choose connection method" → "Drivers"
10. Copy connection string
11. Paste into `.env`:
    ```env
    MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/edulibrary?retryWrites=true&w=majority
    ```

Done! Now run `npm run dev`
