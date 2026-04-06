# EduLibrary - MERN Stack Distributed Systems Demo

A full-stack educational library application demonstrating 25+ distributed systems and backend engineering concepts using the MERN stack.

## 🎯 Purpose

This project serves as a practical demonstration of advanced software engineering concepts including:

- **API Gateway Pattern** - Central entry point for all API requests
- **Rate Limiting & Throttling** - Token bucket algorithm with Redis
- **Circuit Breaker** - Fault tolerance for external services
- **JWT & OAuth** - Authentication and authorization
- **GraphQL & gRPC** - Modern API protocols
- **Caching with Stampede Prevention** - Redis with PER algorithm
- **CSRF Protection** - Double Submit Cookie pattern
- **Pagination** - Offset and cursor-based
- **Idempotency** - Safe retry operations
- **Database Sharding** - MongoDB Atlas sharding
- **ACID Transactions** - Book borrowing operations
- **Webhooks** - Event notifications
- **Backpressure** - Socket.io message handling
- **mTLS** - Service-to-service security
- And more...

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        NGINX (Reverse Proxy)                     │
│                    Load Balancer + mTLS termination              │
└─────────────────────────────────────────────────────────────────┘
                                   │
┌─────────────────────────────────────────────────────────────────┐
│                    API Gateway (Express)                         │
│   Rate Limiting │ Throttling │ JWT/OAuth │ CSRF │ Routing       │
└─────────────────────────────────────────────────────────────────┘
                                   │
        ┌──────────────────────────┼──────────────────────────┐
        │                          │                          │
┌───────▼───────┐         ┌───────▼───────┐         ┌───────▼───────┐
│  Auth Service │         │  Core API     │         │  Chat Service │
│   (Express)   │         │  (Express)    │         │  (Socket.io)  │
│  OAuth + JWT  │         │  GraphQL/REST │         │  Backpressure │
└───────────────┘         └───────────────┘         └───────────────┘
```

## 📁 Project Structure

```
ts-library-app/
├── gateway/           # API Gateway service
│   └── src/
│       ├── middleware/   # Rate limiter, throttler, CSRF, auth
│       └── index.ts      # Gateway entry point
├── services/
│   ├── auth/          # Authentication service
│   ├── core/          # Core business logic (books, users)
│   └── chat/          # Real-time chat service
├── client/            # React frontend
├── shared/            # Shared types, utils, proto files
│   ├── src/
│   │   ├── types/     # TypeScript interfaces
│   │   └── utils/     # Circuit breaker, retry, pagination
│   └── proto/         # gRPC protocol definitions
└── nginx/             # NGINX configuration
```

## 🚀 Getting Started

### Prerequisites

- Node.js 18+
- MongoDB Atlas account (or local MongoDB)
- Redis (local or cloud)

### Installation

```bash
# Install dependencies
npm install

# Copy environment template
cp .env.example .env

# Configure your .env with MongoDB and Redis credentials
```

### Development

```bash
# Run all services
npm run dev

# Run individual services
npm run dev:gateway
npm run dev:auth
npm run dev:core
npm run dev:chat
npm run dev:client
```

## 🔧 Concepts Demonstrated

| Concept         | Location                                | Description                  |
| --------------- | --------------------------------------- | ---------------------------- |
| API Gateway     | `gateway/`                              | Request routing, aggregation |
| Rate Limiting   | `gateway/src/middleware/rateLimiter.ts` | Token bucket with Redis      |
| Throttling      | `gateway/src/middleware/throttler.ts`   | Concurrency control          |
| CSRF Protection | `gateway/src/middleware/csrf.ts`        | Double submit cookie         |
| JWT Auth        | `gateway/src/middleware/auth.ts`        | Token-based auth             |
| Circuit Breaker | `shared/src/utils/circuitBreaker.ts`    | Fault tolerance              |
| Retry/Backoff   | `shared/src/utils/retry.ts`             | Livelock prevention          |
| Pagination      | `shared/src/utils/pagination.ts`        | Offset & cursor              |
| gRPC            | `shared/proto/`                         | Inter-service communication  |

## 📝 License

MIT
