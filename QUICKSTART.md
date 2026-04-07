# Quick Start Guide

## 🚀 Get Running in 5 Minutes

### 1. Install Dependencies

```bash
npm install
cd client && npm install react-router-dom socket.io-client && cd ..
cd services/chat && npm install redis jsonwebtoken && npm install --save-dev @types/jsonwebtoken && cd ../..
```

### 2. Build Shared Package

```bash
cd shared
npm run build
cd ..
```

### 3. Configure Environment

Create `.env` in project root:

```env
MONGODB_URI=mongodb://localhost:27017/edulibrary
REDIS_URL=redis://localhost:6379
JWT_ACCESS_SECRET=change-this-secret-key
JWT_REFRESH_SECRET=change-this-refresh-key
ALLOWED_ORIGINS=http://localhost:5173
```

Create `client/.env`:

```env
VITE_API_URL=http://localhost:3000
VITE_WS_URL=http://localhost:3003
```

### 4. Start MongoDB & Redis

```bash
# MongoDB
mongod

# Redis (in another terminal)
redis-server
```

### 5. Start All Services

```bash
npm run dev
```

### 6. Open Browser

http://localhost:5173

---

## ☁️ Cloud Deployment

### Vercel (Client Only)

```bash
cd client
vercel --prod
```

Set env vars in Vercel:

- `VITE_API_URL` = your backend URL
- `VITE_WS_URL` = your chat service URL

### Railway (Full Stack - Recommended)

1. Push to GitHub
2. Go to railway.app
3. "New Project" → "Deploy from GitHub"
4. Add MongoDB and Redis plugins
5. Deploy each service separately

### Environment Variables for Railway

Add these to each service:

```env
MONGODB_URI=${{MongoDB.MONGO_URL}}
REDIS_URL=${{Redis.REDIS_URL}}
JWT_ACCESS_SECRET=your-secret
JWT_REFRESH_SECRET=your-secret
```

---

## 🐛 Troubleshooting

**Build error?**

```bash
cd shared && npm run build && cd ..
```

**Port in use?**
Change ports in `.env`

**MongoDB error?**
Install MongoDB or use Atlas free tier

**Redis error?**
Install Redis or use Upstash free tier

---

For detailed instructions, see [SETUP.md](./SETUP.md)
