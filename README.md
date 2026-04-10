# EduLibrary - MERN Stack Distributed Systems Demo

A full-stack educational library application demonstrating distributed systems and backend engineering concepts using the MERN stack with TypeScript.

## 🎯 Purpose

This project serves as a practical demonstration of advanced software engineering concepts:

### ✅ Implemented Features

- **API Gateway Pattern** - Central entry point with request routing at :3000.
- **Rate Limiting** - Sliding window algorithm with Redis for brute-force protection.
- **Throttling** - Concurrency control with queue depth limits to prevent service overload.
- **JWT Authentication** - Access/refresh token pairs with automated rotation and CSRF protection.
- **Real-time Chat** - Socket.IO system supporting group rooms and direct messages with AI support.
- **AI Assistant** - Integrated Groq AI assistant (`sys_groq_bot`) for book-related help.
- **GraphQL API** - Rich querying for books, borrows, and user data with Apollo Server.
- **ACID Transactions** - Reliable book borrowing/returning using MongoDB multi-document sessions.
- **Distributed Resilience** - Implementation of Circuit Breaker and Exponential Backoff patterns.
- **gRPC Communication** - High-performance inter-service communication for authentication.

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
│  gRPC :50051  │         │  PER Cache    │         │  Groq AI Bot  │
└───────────────┘         └───────────────┘         └───────────────┘
                                   │
                          ┌────────▼────────┐
                          │   MongoDB       │
                          │   Redis         │
                          └─────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                    React Client :5173                           │
│   Shared Context │ Hybrid GraphQL/REST │ Real-time Fab Widget   │
└─────────────────────────────────────────────────────────────────┘
```

## 📁 Project Structure

```
ts-library-app/
├── gateway/              # Entry point with security middleware
├── services/
│   ├── auth/             # Identity & session management
│   ├── core/             # Library business logic & GraphQL
│   └── chat/             # Socket.IO messaging & AI integration
├── client/               # Single Page Application (React/Vite)
├── shared/               # Shared TS types, protos, and common utils
└── package.json          # Monorepo workspaces configuration
```

## 🚀 Getting Started

### Prerequisites

- **Node.js 18+**
- **MongoDB** (local installation or MongoDB Atlas)
- **Redis** (local installation or cloud-managed like Upstash)

### Installation

1.  **Install All Dependencies**:
    ```bash
    npm install
    ```

2.  **Initialize Environment**:
    ```bash
    node create-dirs.js
    ```
    *This sets up required directories for gRPC and shared services.*

3.  **Environment Variables**:
    Create a `.env` file in the project root. You can find a template in `.env.example`.
    ```bash
    cp .env.example .env
    ```
    *Ensure you provide valid MongoDB and Redis URLs.*

3.  **Start the Development Environment**:
    ```bash
    npm run dev
    ```
    This command starts the Gateway, Auth, Core, Chat, and Client services simultaneously.

## 🔧 Core Concepts & Implementations

| Concept                | Description                                           | Implementation Path                     |
| ---------------------- | ----------------------------------------------------- | --------------------------------------- |
| **API Gateway**        | Central routing and security enforcement point.       | `gateway/src/index.ts`                  |
| **Rate Limiter**       | Prevents abuse via Redis-backed sliding windows.      | `gateway/src/middleware/rateLimiter.ts` |
| **GraphQL**            | Flexible data fetching for books and user activity.   | `services/core/src/graphql/`            |
| **Real-time Chat**     | Persistent WebSocket system with unread tracking.      | `services/chat/src/`                    |
| **AI Assistant**       | LLM-powered bot integrated directly into the chat.    | `services/chat/src/index.ts`            |
| **Resilience**         | Circuit Breaker & Retries for inter-service stability. | `shared/src/utils/`                     |

## 🎨 Professional UX

- **Aesthetic Dark Mode**: A premium, obsidian-themed UI with vibrant purple accents.
- **Floating Chat Widget**: Access your messages from any page without losing your place.
- **Instant Search**: Search through thousands of books with live results and category filters.
- **Mobile First**: Responsive layouts tailored for both desktop and mobile devices.

## 📝 License

MIT
