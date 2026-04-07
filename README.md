# EduLibrary - MERN Stack Distributed Systems Demo

A full-stack educational library application demonstrating distributed systems and backend engineering concepts using the MERN stack with TypeScript.

## 🎯 Purpose

This project serves as a practical demonstration of advanced software engineering concepts:

### ✅ Implemented

- **API Gateway Pattern** - Central entry point with request routing
- **Rate Limiting** - Token bucket algorithm with Redis (sliding window)
- **Throttling** - Concurrency control with queue depth limits
- **Circuit Breaker** - Fault tolerance with state tracking
- **JWT Authentication** - Access/refresh token pairs with rotation
- **OAuth 2.0** - Google and GitHub social login
- **GraphQL API** - Query books, borrows with pagination
- **gRPC** - Inter-service communication (auth validation)
- **Cache Stampede Prevention** - Probabilistic Early Recomputation (PER)
- **CSRF Protection** - Double Submit Cookie pattern
- **Pagination** - Offset and cursor-based utilities
- **ACID Transactions** - MongoDB sessions for book borrowing
- **Real-time Chat** - Socket.IO with room management, backpressure
- **Retry with Backoff** - Exponential backoff with jitter

### 🔮 Planned (Not Yet Implemented)

- NGINX reverse proxy / load balancer
- mTLS for service-to-service security
- Webhooks for event notifications
- Database sharding
- Idempotency keys

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    API Gateway (Express) :3000                  │
│   Rate Limiting │ Throttling │ JWT/OAuth │ CSRF │ Routing       │
└─────────────────────────────────────────────────────────────────┘
                                   │
        ┌──────────────────────────┼──────────────────────────┐
        │                          │                          │
┌───────▼───────┐         ┌───────▼───────┐         ┌───────▼───────┐
│  Auth Service │         │  Core Service │         │  Chat Service │
│    :3001      │         │    :3002      │         │    :3003      │
│  OAuth + JWT  │         │  GraphQL/REST │         │  Socket.IO    │
│  gRPC :50051  │         │  PER Cache    │         │  Backpressure │
└───────────────┘         └───────────────┘         └───────────────┘
        │                          │                          │
        └──────────────────────────┴──────────────────────────┘
                                   │
                          ┌────────▼────────┐
                          │   MongoDB       │
                          │   Redis         │
                          └─────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                    React Client :5173                           │
│      Dark Mode │ Auth │ Books │ Chat │ Socket.IO                │
└─────────────────────────────────────────────────────────────────┘
```

## 📁 Project Structure

```
ts-library-app/
├── gateway/              # API Gateway service
│   └── src/
│       ├── middleware/   # Rate limiter, throttler, CSRF, auth
│       └── index.ts      # Gateway entry point
├── services/
│   ├── auth/             # Authentication service (JWT + OAuth)
│   ├── core/             # Core API (GraphQL, books, borrowing)
│   └── chat/             # Real-time chat (Socket.IO)
├── client/               # React frontend (dark mode)
│   └── src/
│       └── App.tsx       # Single-file app with all components
├── shared/               # Shared types, utils, gRPC
│   ├── src/
│   │   ├── types/        # TypeScript interfaces
│   │   ├── utils/        # Circuit breaker, retry, pagination
│   │   └── grpc/         # gRPC client/server wrappers
│   └── proto/            # Protocol buffer definitions
└── package.json          # Workspace root
```

## 🚀 Getting Started

### Prerequisites

- Node.js 18+
- MongoDB (local or Atlas)
- Redis (local or cloud)

### Installation

```bash
# Install dependencies
npm install

# Setup gRPC files (run once)
node create-dirs.js

# Copy environment template
cp .env.example .env

# Configure your .env with MongoDB and Redis credentials
```

### Environment Variables

```env
# MongoDB
MONGODB_URI=mongodb://localhost:27017/edulibrary

# Redis
REDIS_URL=redis://localhost:6379

# JWT Secrets
JWT_ACCESS_SECRET=your-access-secret
JWT_REFRESH_SECRET=your-refresh-secret

# OAuth (optional)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=

# Service Ports
GATEWAY_PORT=3000
AUTH_PORT=3001
CORE_PORT=3002
CHAT_PORT=3003
AUTH_GRPC_PORT=50051
```

### Development

```bash
# Run all services concurrently
npm run dev

# Run individual services
npm run dev:gateway   # API Gateway on :3000
npm run dev:auth      # Auth service on :3001
npm run dev:core      # Core service on :3002
npm run dev:chat      # Chat service on :3003
npm run dev:client    # React client on :5173
```

## 🔧 Concepts Reference

| Concept                | Location                              | Description                        |
| ---------------------- | ------------------------------------- | ---------------------------------- |
| API Gateway            | `gateway/src/index.ts`                | Request routing & aggregation      |
| Rate Limiting          | `gateway/src/middleware/rateLimiter.ts` | Sliding window with Redis        |
| Throttling             | `gateway/src/middleware/throttler.ts` | Token bucket concurrency control   |
| CSRF Protection        | `gateway/src/middleware/csrf.ts`      | Double submit cookie pattern       |
| JWT Auth               | `gateway/src/middleware/auth.ts`      | Access/refresh token validation    |
| OAuth 2.0              | `services/auth/src/`                  | Google + GitHub strategies         |
| GraphQL                | `services/core/src/`                  | Apollo Server with resolvers       |
| Cache (PER)            | `services/core/src/cacheService.ts`   | Probabilistic Early Recomputation  |
| ACID Transactions      | `services/core/src/resolvers.ts`      | MongoDB sessions for borrowing     |
| Real-time Chat         | `services/chat/src/index.ts`          | Socket.IO with backpressure        |
| Circuit Breaker        | `shared/src/utils/circuitBreaker.ts`  | Fault tolerance pattern            |
| Retry/Backoff          | `shared/src/utils/retry.ts`           | Exponential backoff with jitter    |
| Pagination             | `shared/src/utils/pagination.ts`      | Offset & cursor-based              |
| gRPC                   | `shared/src/grpc/`                    | Inter-service auth validation      |

## 🎨 Client Features

The React client (`client/`) includes:
- 🌙 Dark mode design with purple accents
- 🔐 Login/Register with JWT auth
- 📚 Book browsing with search & pagination
- 📖 Book detail with borrow/return
- 💬 Real-time chat via Socket.IO
- 📱 Fully responsive layout

## 📝 License

MIT
