/**
 * Setup script - Run this first to create directories and modular files
 * Usage: node setup.js
 */
const fs = require('fs');
const path = require('path');

const srcDir = path.join(__dirname, 'src');

const directories = [
  'api',
  'context',
  'hooks',
  'pages',
  'components',
  'types',
];

// Create directories
console.log('Creating directories...');
directories.forEach(dir => {
  const dirPath = path.join(srcDir, dir);
  fs.mkdirSync(dirPath, { recursive: true });
  console.log(`  ✓ Created: src/${dir}`);
});

// Create type definitions file
console.log('\nCreating type definitions...');
const typesContent = `export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'student' | 'teacher' | 'admin';
  avatar?: string;
  department?: string;
  createdAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  isbn: string;
  description?: string;
  coverImage?: string;
  category: string;
  totalCopies: number;
  availableCopies: number;
  publishedYear?: number;
  publisher?: string;
}

export interface Borrow {
  id: string;
  bookId: string;
  userId: string;
  borrowedAt: string;
  dueDate: string;
  returnedAt?: string;
  book?: Book;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  content: string;
  timestamp: string;
  read: boolean;
}

export interface ChatRoom {
  id: string;
  name: string;
  participants: string[];
  lastMessage?: ChatMessage;
  unreadCount: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ApiError {
  message: string;
  code?: string;
  status?: number;
}
`;
fs.writeFileSync(path.join(srcDir, 'types', 'index.ts'), typesContent);
console.log('  ✓ Created: src/types/index.ts');

// Create API client
console.log('\nCreating API client...');
const apiClientContent = `import type {
  User,
  AuthTokens,
  LoginCredentials,
  RegisterData,
  Book,
  Borrow,
  PaginatedResponse,
} from '../types';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

class ApiClient {
  private baseUrl: string;
  private accessToken: string | null = null;
  private refreshToken: string | null = null;
  private onTokenRefresh?: (tokens: AuthTokens) => void;
  private onAuthError?: () => void;

  constructor(baseUrl: string = API_URL) {
    this.baseUrl = baseUrl;
    this.loadTokens();
  }

  private loadTokens(): void {
    this.accessToken = localStorage.getItem('accessToken');
    this.refreshToken = localStorage.getItem('refreshToken');
  }

  setTokens(tokens: AuthTokens): void {
    this.accessToken = tokens.accessToken;
    this.refreshToken = tokens.refreshToken;
    localStorage.setItem('accessToken', tokens.accessToken);
    localStorage.setItem('refreshToken', tokens.refreshToken);
  }

  clearTokens(): void {
    this.accessToken = null;
    this.refreshToken = null;
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  setOnTokenRefresh(callback: (tokens: AuthTokens) => void): void {
    this.onTokenRefresh = callback;
  }

  setOnAuthError(callback: () => void): void {
    this.onAuthError = callback;
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const url = \`\${this.baseUrl}\${endpoint}\`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (this.accessToken) {
      headers['Authorization'] = \`Bearer \${this.accessToken}\`;
    }

    let response = await fetch(url, { ...options, headers });

    if (response.status === 401 && this.refreshToken) {
      const refreshed = await this.tryRefreshToken();
      if (refreshed) {
        headers['Authorization'] = \`Bearer \${this.accessToken}\`;
        response = await fetch(url, { ...options, headers });
      } else {
        this.clearTokens();
        this.onAuthError?.();
        throw new Error('Session expired. Please login again.');
      }
    }

    if (!response.ok) {
      const error = await response.json().catch(() => ({
        message: response.statusText,
      }));
      throw error;
    }

    return response.json();
  }

  private async tryRefreshToken(): Promise<boolean> {
    try {
      const response = await fetch(\`\${this.baseUrl}/api/auth/refresh\`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: this.refreshToken }),
      });

      if (!response.ok) return false;

      const tokens: AuthTokens = await response.json();
      this.setTokens(tokens);
      this.onTokenRefresh?.(tokens);
      return true;
    } catch {
      return false;
    }
  }

  async register(data: RegisterData): Promise<User> {
    return this.request<User>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async login(credentials: LoginCredentials): Promise<AuthTokens> {
    const tokens = await this.request<AuthTokens>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
    this.setTokens(tokens);
    return tokens;
  }

  async logout(): Promise<void> {
    this.clearTokens();
  }

  async getMe(): Promise<User> {
    return this.request<User>('/api/auth/me');
  }

  private async graphql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
    const result = await this.request<{ data: T; errors?: Array<{ message: string }> }>(
      '/graphql',
      {
        method: 'POST',
        body: JSON.stringify({ query, variables }),
      }
    );

    if (result.errors && result.errors.length > 0) {
      throw new Error(result.errors[0].message);
    }

    return result.data;
  }

  async getBooks(params?: {
    page?: number;
    pageSize?: number;
    search?: string;
    category?: string;
  }): Promise<PaginatedResponse<Book>> {
    const { page = 1, pageSize = 12, search, category } = params || {};
    
    const query = \`
      query GetBooks($page: Int, $pageSize: Int, $search: String, $category: String) {
        books(page: $page, pageSize: $pageSize, search: $search, category: $category) {
          items {
            id
            title
            author
            isbn
            description
            coverImage
            category
            totalCopies
            availableCopies
            publishedYear
            publisher
          }
          total
          page
          pageSize
          totalPages
        }
      }
    \`;

    const result = await this.graphql<{ books: PaginatedResponse<Book> }>(query, {
      page,
      pageSize,
      search: search || null,
      category: category || null,
    });

    return result.books;
  }

  async getBook(id: string): Promise<Book> {
    const query = \`
      query GetBook($id: ID!) {
        book(id: $id) {
          id
          title
          author
          isbn
          description
          coverImage
          category
          totalCopies
          availableCopies
          publishedYear
          publisher
        }
      }
    \`;

    const result = await this.graphql<{ book: Book }>(query, { id });
    return result.book;
  }

  async getMyBorrows(): Promise<Borrow[]> {
    const query = \`
      query GetMyBorrows {
        myBorrows {
          id
          bookId
          userId
          borrowedAt
          dueDate
          returnedAt
          book {
            id
            title
            author
            coverImage
          }
        }
      }
    \`;

    const result = await this.graphql<{ myBorrows: Borrow[] }>(query);
    return result.myBorrows;
  }

  async borrowBook(bookId: string): Promise<Borrow> {
    const mutation = \`
      mutation BorrowBook($bookId: ID!) {
        borrowBook(bookId: $bookId) {
          id
          bookId
          userId
          borrowedAt
          dueDate
        }
      }
    \`;

    const result = await this.graphql<{ borrowBook: Borrow }>(mutation, { bookId });
    return result.borrowBook;
  }

  async returnBook(borrowId: string): Promise<Borrow> {
    const mutation = \`
      mutation ReturnBook($borrowId: ID!) {
        returnBook(borrowId: $borrowId) {
          id
          bookId
          userId
          borrowedAt
          dueDate
          returnedAt
        }
      }
    \`;

    const result = await this.graphql<{ returnBook: Borrow }>(mutation, { borrowId });
    return result.returnBook;
  }
}

export const apiClient = new ApiClient();
export default apiClient;
`;
fs.writeFileSync(path.join(srcDir, 'api', 'client.ts'), apiClientContent);
console.log('  ✓ Created: src/api/client.ts');

// Create AuthContext
console.log('\nCreating AuthContext...');
const authContextContent = `import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import type { User, LoginCredentials, RegisterData } from '../types';
import { apiClient } from '../api/client';

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials: LoginCredentials) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const token = apiClient.getAccessToken();
    if (token) {
      apiClient.getMe()
        .then(setUser)
        .catch(() => {
          apiClient.clearTokens();
        })
        .finally(() => setIsLoading(false));
    } else {
      setIsLoading(false);
    }

    apiClient.setOnAuthError(() => {
      setUser(null);
    });
  }, []);

  const login = async (credentials: LoginCredentials) => {
    await apiClient.login(credentials);
    const userData = await apiClient.getMe();
    setUser(userData);
  };

  const register = async (data: RegisterData) => {
    await apiClient.register(data);
    await login({ email: data.email, password: data.password });
  };

  const logout = () => {
    apiClient.logout();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: !!user, isLoading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
`;
fs.writeFileSync(path.join(srcDir, 'context', 'AuthContext.tsx'), authContextContent);
console.log('  ✓ Created: src/context/AuthContext.tsx');

// Create useSocket hook
console.log('\nCreating hooks...');
const useSocketContent = `import { useRef, useState, useCallback, useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';

const WS_URL = import.meta.env.VITE_WS_URL || 'http://localhost:3003';

export function useSocket() {
  const socketRef = useRef<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  const connect = useCallback((token: string) => {
    if (socketRef.current?.connected) return;

    socketRef.current = io(WS_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });

    socketRef.current.on('connect', () => setIsConnected(true));
    socketRef.current.on('disconnect', () => setIsConnected(false));
  }, []);

  const disconnect = useCallback(() => {
    socketRef.current?.disconnect();
    socketRef.current = null;
    setIsConnected(false);
  }, []);

  const emit = useCallback((event: string, data?: unknown) => {
    socketRef.current?.emit(event, data);
  }, []);

  const on = useCallback((event: string, handler: (...args: unknown[]) => void) => {
    socketRef.current?.on(event, handler);
    return () => {
      socketRef.current?.off(event, handler);
    };
  }, []);

  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
    };
  }, []);

  return { socket: socketRef.current, isConnected, connect, disconnect, emit, on };
}
`;
fs.writeFileSync(path.join(srcDir, 'hooks', 'useSocket.ts'), useSocketContent);
console.log('  ✓ Created: src/hooks/useSocket.ts');

// Create useAuth hook re-export
const useAuthContent = `export { useAuth } from '../context/AuthContext';
`;
fs.writeFileSync(path.join(srcDir, 'hooks', 'useAuth.ts'), useAuthContent);
console.log('  ✓ Created: src/hooks/useAuth.ts');

console.log('\\n✅ Setup complete! Now run: npm install');
console.log('\\nNote: The main App.tsx contains all components inline for simplicity.');
console.log('The modular files have been created in case you want to refactor later.');

