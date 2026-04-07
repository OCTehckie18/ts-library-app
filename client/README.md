# EduLibrary Client

A dark mode React client for the EduLibrary digital library management system.

## Features

- 📚 **Book Management**: Browse, search, and filter books by category
- 🔐 **Authentication**: Login/Register with JWT-based auth
- 📖 **Borrowing System**: Borrow and return books
- 💬 **Real-time Chat**: Socket.IO-powered chat with teachers and students
- 🌙 **Dark Mode**: Beautiful dark theme with purple/blue accents

## Tech Stack

- React 19 with TypeScript
- React Router DOM v7
- Socket.IO Client
- Vite

## Getting Started

### Prerequisites

- Node.js 18+
- npm or yarn

### Installation

1. **Run the setup script** (creates directories and modular files):

   ```bash
   node setup.js
   ```

2. **Install dependencies**:

   ```bash
   npm install
   ```

3. **Configure environment** (optional):

   ```bash
   cp .env.example .env
   ```

   Edit `.env` to set:
   - `VITE_API_URL` - Backend API URL (default: http://localhost:3000)
   - `VITE_WS_URL` - WebSocket URL for chat (default: http://localhost:3003)

4. **Start development server**:
   ```bash
   npm run dev
   ```

## Project Structure

```
src/
├── api/
│   └── client.ts          # Typed API client with auth
├── context/
│   └── AuthContext.tsx    # Auth state management
├── hooks/
│   ├── useAuth.ts         # Auth hook re-export
│   └── useSocket.ts       # Socket.IO hook
├── pages/                  # (Available for refactoring)
├── components/            # (Available for refactoring)
├── types/
│   └── index.ts           # TypeScript interfaces
├── App.tsx                # Main app with all components
├── main.tsx               # Entry point
└── index.css              # Dark mode styles
```

## API Endpoints

### REST API (via gateway on port 3000)

- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login and get tokens
- `POST /api/auth/refresh` - Refresh access token
- `GET /api/auth/me` - Get current user info (requires auth)

### GraphQL (on /graphql)

- `books` - List books with pagination and filters
- `book(id)` - Get single book details
- `myBorrows` - Get user's borrowed books
- `borrowBook(bookId)` - Borrow a book
- `returnBook(borrowId)` - Return a book

### Socket.IO Events (port 3003)

- `join_room` / `leave_room` - Chat room management
- `send_message` - Send a message
- `new_message` - Receive messages
- `typing` / `user_typing` - Typing indicators
- `mark_read` - Mark messages as read

## Design System

### Colors

- Background: `#0f0f0f` to `#1a1a2e` gradient
- Cards: `#1e1e2f` with `#2e2e45` border
- Accent: `#8b5cf6` (purple)
- Text: `#ffffff` (primary), `#a1a1aa` (secondary)

### Available Classes

- `.btn`, `.btn-primary`, `.btn-secondary`, `.btn-ghost`
- `.card`, `.book-card`, `.auth-card`
- `.form-input`, `.form-group`, `.form-label`
- `.alert-error`, `.alert-success`, `.alert-warning`
- `.badge-primary`, `.badge-success`, `.badge-error`

## Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run lint` - Run ESLint
- `npm run preview` - Preview production build
