# EduLibrary - Setup & Deployment Guide

## 📋 Prerequisites

Before you begin, ensure you have:

- ✅ Node.js 18+ installed
- ✅ MongoDB (local or MongoDB Atlas)
- ✅ Redis (local or Upstash/Redis Cloud)
- ✅ Vercel account (for deployment)

---

## 🚀 Local Setup (Step-by-Step)

### Step 1: Install Dependencies

```bash
cd c:\Users\Omkaar\Desktop\Projects\ts-library-app
npm install
```

This will install all dependencies for all workspaces (gateway, services, client, shared).

### Step 2: Install Additional Client Dependencies

The client needs additional packages that were added:

```bash
cd client
npm install react-router-dom socket.io-client
cd ..
```

### Step 3: Install Chat Service Dependencies

```bash
cd services/chat
npm install redis jsonwebtoken
npm install --save-dev @types/jsonwebtoken
cd ../..
```

### Step 4: Build Shared Package

The shared package needs to be built first since other services depend on it:

```bash
cd shared
npm run build
cd ..
```

### Step 5: Configure Environment Variables

Create a `.env` file in the project root:

```bash
# Copy the example
cp .env.example .env
```

Edit `.env` with your actual values:

```env
# MongoDB (Required)
MONGODB_URI=mongodb://localhost:27017/edulibrary
# Or MongoDB Atlas:
# MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/edulibrary

# Redis (Required)
REDIS_URL=redis://localhost:6379
# Or Upstash/Redis Cloud:
# REDIS_URL=redis://default:password@host:port

# JWT Secrets (Required - use strong random strings)
JWT_ACCESS_SECRET=your-super-secret-access-key-change-this
JWT_REFRESH_SECRET=your-super-secret-refresh-key-change-this

# OAuth (Optional - only if you want Google/GitHub login)
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret
GITHUB_CLIENT_ID=your-github-client-id
GITHUB_CLIENT_SECRET=your-github-client-secret

# Service Ports (Default values, change if needed)
GATEWAY_PORT=3000
AUTH_PORT=3001
CORE_PORT=3002
CHAT_PORT=3003
AUTH_GRPC_PORT=50051

# Frontend URLs
ALLOWED_ORIGINS=http://localhost:5173,http://localhost:3000
```

### Step 6: Create Client Environment File

Create `client/.env`:

```env
VITE_API_URL=http://localhost:3000
VITE_WS_URL=http://localhost:3003
```

### Step 7: Start All Services

From the project root:

```bash
npm run dev
```

This will start:

- ✅ Gateway on http://localhost:3000
- ✅ Auth service on http://localhost:3001
- ✅ Core service on http://localhost:3002
- ✅ Chat service on http://localhost:3003
- ✅ React client on http://localhost:5173

### Step 8: Test the Application

Open http://localhost:5173 in your browser. You should see the dark-themed login page.

---

## 🌐 Vercel Deployment

### Important Note about Vercel Limitations

⚠️ **Vercel is designed for serverless functions and static sites, NOT for long-running Node.js servers or WebSocket services.**

This architecture has:

- **Gateway** - Express server (long-running)
- **Auth Service** - Express server (long-running)
- **Core Service** - Express + GraphQL (long-running)
- **Chat Service** - Socket.IO (WebSocket - long-running)
- **Client** - React app (✅ can deploy to Vercel)

### Recommended Deployment Architecture

#### Option A: Deploy Only Client to Vercel (Recommended)

Deploy the React client to Vercel and host backend services elsewhere:

**Backend hosting options:**

- **Railway.app** - Great for Node.js services ($5/month)
- **Render.com** - Free tier available
- **Fly.io** - Good for Docker containers
- **DigitalOcean App Platform** - Scalable option
- **Heroku** - Classic option

**Client deployment to Vercel:**

1. Create `vercel.json` in `client/` directory:

```json
{
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "devCommand": "npm run dev",
  "installCommand": "npm install"
}
```

2. Deploy:

```bash
cd client
vercel --prod
```

3. Set environment variables in Vercel dashboard:

```
VITE_API_URL=https://your-backend.railway.app
VITE_WS_URL=https://your-chat.railway.app
```

#### Option B: Convert to Serverless (Major Refactoring Required)

To deploy the full app on Vercel, you'd need to:

1. **Convert services to serverless functions** (api/auth.ts, api/books.ts, etc.)
2. **Replace Socket.IO** with Pusher, Ably, or Supabase Realtime
3. **Use Vercel KV** for Redis (rate limiting, caching)
4. **Remove gRPC** (not supported in serverless)
5. **Stateless architecture** (no in-memory state)

This is a significant rewrite and defeats the purpose of this distributed systems demo.

---

## 🐳 Docker Deployment (Alternative)

For the full application, Docker is a better approach:

### Docker Compose Setup

Create `docker-compose.yml`:

```yaml
version: "3.8"

services:
  mongodb:
    image: mongo:7
    ports:
      - "27017:27017"
    volumes:
      - mongo_data:/data/db

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"

  gateway:
    build:
      context: .
      dockerfile: gateway/Dockerfile
    ports:
      - "3000:3000"
    environment:
      - MONGODB_URI=mongodb://mongodb:27017/edulibrary
      - REDIS_URL=redis://redis:6379
    depends_on:
      - mongodb
      - redis

  auth:
    build:
      context: .
      dockerfile: services/auth/Dockerfile
    ports:
      - "3001:3001"
      - "50051:50051"
    environment:
      - MONGODB_URI=mongodb://mongodb:27017/edulibrary
      - REDIS_URL=redis://redis:6379
    depends_on:
      - mongodb
      - redis

  core:
    build:
      context: .
      dockerfile: services/core/Dockerfile
    ports:
      - "3002:3002"
    environment:
      - MONGODB_URI=mongodb://mongodb:27017/edulibrary
      - REDIS_URL=redis://redis:6379
    depends_on:
      - mongodb
      - redis

  chat:
    build:
      context: .
      dockerfile: services/chat/Dockerfile
    ports:
      - "3003:3003"
    environment:
      - MONGODB_URI=mongodb://mongodb:27017/edulibrary
      - REDIS_URL=redis://redis:6379
    depends_on:
      - mongodb
      - redis

  client:
    build:
      context: ./client
      dockerfile: Dockerfile
    ports:
      - "5173:5173"
    environment:
      - VITE_API_URL=http://localhost:3000
      - VITE_WS_URL=http://localhost:3003

volumes:
  mongo_data:
```

Deploy to:

- **DigitalOcean App Platform**
- **AWS ECS**
- **Google Cloud Run**
- **Azure Container Instances**

---

## 📊 Recommended Deployment Strategy

### For Learning/Demo:

✅ **Local development** - Use `npm run dev`
✅ **Railway/Render** - Free tiers for hosting all services

### For Production (if you scale this):

✅ **Client**: Vercel or Netlify
✅ **Backend**: Railway, Render, or AWS ECS
✅ **Database**: MongoDB Atlas (M0 free tier)
✅ **Cache**: Upstash Redis (free tier)

---

## 🔧 Troubleshooting

### Common Issues:

1. **"Cannot find module '@edulibrary/shared'"**

   ```bash
   cd shared
   npm run build
   cd ..
   ```

2. **MongoDB connection error**
   - Ensure MongoDB is running: `mongod` or check Atlas connection string
   - Verify MONGODB_URI in .env

3. **Redis connection error**
   - Ensure Redis is running: `redis-server` or check cloud Redis URL
   - Verify REDIS_URL in .env

4. **Port already in use**
   - Change port in .env (e.g., GATEWAY_PORT=3001)
   - Or kill the process using the port

5. **TypeScript build errors**
   ```bash
   npm run build --workspaces
   ```

---

## 📝 Next Steps

1. ✅ Follow local setup steps above
2. ✅ Test locally at http://localhost:5173
3. ✅ Choose deployment strategy:
   - **Quick demo**: Railway.app (all services)
   - **Production-like**: Vercel (client) + Railway (backend)
   - **Full control**: Docker on DigitalOcean/AWS

4. ✅ Set up cloud MongoDB (Atlas M0 free tier)
5. ✅ Set up cloud Redis (Upstash free tier)
6. ✅ Deploy!

---

## 🎯 Summary

**For Vercel deployment of the full stack**: Not recommended due to:

- Long-running servers (Express)
- WebSocket (Socket.IO)
- gRPC (not supported)

**Best approach**:

- Deploy **client only** to Vercel
- Deploy **backend** to Railway/Render
- Use MongoDB Atlas + Upstash Redis

**Easiest full-stack deployment**:

- Railway.app (supports all services + databases)
- One-click deploy from GitHub

Let me know if you want help setting up Railway or Docker deployment!
