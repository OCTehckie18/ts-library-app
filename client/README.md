# EduLibrary Client

A premium, feature-rich React application providing a modern interface for the EduLibrary ecosystem.

## 🚀 Key Features

- 📚 **Library Dashboard**: Interactive browsing with search, pagination, and category filters.
- 💬 **Unified Chat System**: 
  - **Shared WebSocket**: A persistent connection shared across all components via `SocketProvider`.
  - **Floating Action Button**: A real-time chat widget accessible from every page with unread counters.
  - **AI Integration**: Direct access to `Meta AI` (Groq) for book recommendations and help.
  - **Direct Messaging**: Switch between global discussion rooms and private user DMs.
- 🔐 **Secure Authentication**: JWT-based session management with automatic token inclusion for all API calls.
- 🌙 **Modern Aesthetics**: A high-end dark mode design using HSL color tokens and glassmorphism.

## 🛠 Tech Stack

- **Framework**: React 19 + TypeScript
- **Styling**: Vanilla CSS (Standard naming conventions)
- **Networking**: 
  - **Socket.IO Client**: Real-time event handling.
  - **Typed API Client**: Custom fetch wrapper for REST and GraphQL.
- **Routing**: React Router 7.

## 📁 Internal Architecture

The client is designed as a modular SPA, currently leveraging a high-performance single-file structure for core logic to minimize bundle fragmentation during rapid development.

- `src/App.tsx`: Contains the core Application logic, Routes, and primary Context Providers.
  - `AuthProvider`: Manages user sessions and login/logout state.
  - `SocketProvider`: Manages the global WebSocket connection and event buffering.
- `src/index.css`: The central design system containing the theme variables and component styles.

## ⚙️ Getting Started

### Prerequisites

- Node.js 18+
- The EduLibrary backend services (Gateway, Auth, Core, Chat) running on their respective ports.

### Installation

1.  **Install dependencies**:
    ```bash
    npm install
    ```

2.  **Environment Configuration**:
    Create a `.env` file in the `client/` directory:
    ```env
    VITE_API_URL=http://localhost:3000
    VITE_WS_URL=http://localhost:3003
    ```

3.  **Start Development Server**:
    ```bash
    npm run dev
    ```

## 🎨 Professional Design System

The application uses a curated dark mode palette:
- **Primary Color**: `hsl(260, 80%, 65%)` (Vibrant Purple)
- **Background**: `hsl(240, 15%, 5%)` (Obsidian)
- **Surface**: `hsl(240, 10%, 12%)` (Deep Gray)

To maintain consistent styling, use the predefined classes in `index.css`:
- `.card`: For content containers.
- `.btn-primary`: For primary actions.
- `.badge`: For status indicators (Success, Warning, Error).

## 📝 Scripts

- `npm run dev`: Start Vite development server.
- `npm run build`: Compile TypeScript and build for production.
- `npm run preview`: Serve the production build locally.
