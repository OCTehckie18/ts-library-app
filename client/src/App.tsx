import {
  useState,
  useEffect,
  createContext,
  useContext,
  useCallback,
  useRef,
  type ReactNode,
  type FormEvent,
} from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  useNavigate,
  useParams,
  useLocation,
  Navigate,
} from "react-router-dom";
import { io, type Socket } from "socket.io-client";
import "./index.css";

// ============================================================================
// Types
// ============================================================================
interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: "student" | "teacher" | "admin";
  avatar?: string;
  department?: string;
  createdAt: string;
}

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

interface LoginCredentials {
  email: string;
  password: string;
}

interface RegisterData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

interface Book {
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

interface Borrow {
  id: string;
  bookId: string;
  userId: string;
  borrowedAt: string;
  dueDate: string;
  returnedAt?: string;
  book?: Book;
}

interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  content: string;
  timestamp: string;
  read: boolean;
}

interface ChatRoom {
  id: string;
  name: string;
  participants: string[];
  lastMessage?: ChatMessage;
  unreadCount: number;
}

interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// ============================================================================
// API Client
// ============================================================================
const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3000";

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
    this.accessToken = localStorage.getItem("accessToken");
    this.refreshToken = localStorage.getItem("refreshToken");
  }

  setTokens(tokens: AuthTokens): void {
    this.accessToken = tokens.accessToken;
    this.refreshToken = tokens.refreshToken;
    localStorage.setItem("accessToken", tokens.accessToken);
    localStorage.setItem("refreshToken", tokens.refreshToken);
  }

  clearTokens(): void {
    this.accessToken = null;
    this.refreshToken = null;
    localStorage.removeItem("accessToken");
    localStorage.removeItem("refreshToken");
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

  private async request<T>(
    endpoint: string,
    options: RequestInit = {},
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(options.headers as Record<string, string>),
    };

    if (this.accessToken) {
      headers["Authorization"] = `Bearer ${this.accessToken}`;
    }

    let response = await fetch(url, {
      ...options,
      headers,
      credentials: "include",
    });

    if (response.status === 401 && this.refreshToken) {
      const refreshed = await this.tryRefreshToken();
      if (refreshed) {
        headers["Authorization"] = `Bearer ${this.accessToken}`;
        response = await fetch(url, {
          ...options,
          headers,
          credentials: "include",
        });
      } else {
        this.clearTokens();
        this.onAuthError?.();
        throw new Error("Session expired. Please login again.");
      }
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({
        error: { message: response.statusText },
      }));
      // Handle API error format: { success: false, error: { code, message } }
      const errorMessage =
        errorData?.error?.message || errorData?.message || response.statusText;
      throw new Error(errorMessage);
    }

    return response.json();
  }

  private async tryRefreshToken(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/api/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: this.refreshToken }),
        credentials: "include",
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

  async register(
    data: RegisterData,
  ): Promise<{ user: User; tokens: AuthTokens }> {
    const response = await this.request<{
      success: boolean;
      data: { user: User; tokens: AuthTokens };
    }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(data),
    });
    this.setTokens(response.data.tokens);
    return response.data;
  }

  async login(
    credentials: LoginCredentials,
  ): Promise<{ user: User; tokens: AuthTokens }> {
    const response = await this.request<{
      success: boolean;
      data: { user: User; tokens: AuthTokens };
    }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(credentials),
    });
    this.setTokens(response.data.tokens);
    return response.data;
  }

  async logout(): Promise<void> {
    this.clearTokens();
  }

  async getMe(): Promise<User> {
    const response = await this.request<{
      success: boolean;
      data: { user: User };
    }>("/api/auth/me");
    const user = response.data.user;
    return {
      id: (user as any)._id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      department: user.department,
      createdAt: new Date().toISOString(),
    };
  }

  private async graphql<T>(
    query: string,
    variables?: Record<string, unknown>,
  ): Promise<T> {
    const result = await this.request<{
      data: T;
      errors?: Array<{ message: string }>;
    }>("/graphql", {
      method: "POST",
      body: JSON.stringify({ query, variables }),
    });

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

    const query = `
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
    `;

    const result = await this.graphql<{ books: PaginatedResponse<Book> }>(
      query,
      {
        page,
        pageSize,
        search: search || null,
        category: category || null,
      },
    );

    return result.books;
  }

  async getBook(id: string): Promise<Book> {
    const query = `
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
    `;

    const result = await this.graphql<{ book: Book }>(query, { id });
    return result.book;
  }

  async getMyBorrows(): Promise<Borrow[]> {
    const query = `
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
    `;

    const result = await this.graphql<{ myBorrows: Borrow[] }>(query);
    return result.myBorrows;
  }

  async borrowBook(bookId: string): Promise<Borrow> {
    const mutation = `
      mutation BorrowBook($bookId: ID!) {
        borrowBook(bookId: $bookId) {
          id
          bookId
          userId
          borrowedAt
          dueDate
        }
      }
    `;

    const result = await this.graphql<{ borrowBook: Borrow }>(mutation, {
      bookId,
    });
    return result.borrowBook;
  }

  async returnBook(borrowId: string): Promise<Borrow> {
    const mutation = `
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
    `;

    const result = await this.graphql<{ returnBook: Borrow }>(mutation, {
      borrowId,
    });
    return result.returnBook;
  }
}

const apiClient = new ApiClient();

// ============================================================================
// Auth Context
// ============================================================================
interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials: LoginCredentials) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const token = apiClient.getAccessToken();
    if (token) {
      apiClient
        .getMe()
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
    const { user } = await apiClient.login(credentials);
    setUser({
      id: (user as any)._id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      department: user.department,
      createdAt: new Date().toISOString(),
    });
  };

  const register = async (data: RegisterData) => {
    const { user } = await apiClient.register(data);
    setUser({
      id: (user as any)._id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      department: user.department,
      createdAt: new Date().toISOString(),
    });
  };

  const logout = () => {
    apiClient.logout();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}

// ============================================================================
// Socket Hook
// ============================================================================
const WS_URL = import.meta.env.VITE_WS_URL || "http://localhost:3003";

function useSocket() {
  const socketRef = useRef<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  const connect = useCallback((token: string) => {
    if (socketRef.current?.connected) return;

    socketRef.current = io(WS_URL, {
      auth: { token },
      transports: ["websocket", "polling"],
    });

    socketRef.current.on("connect", () => setIsConnected(true));
    socketRef.current.on("disconnect", () => setIsConnected(false));
  }, []);

  const disconnect = useCallback(() => {
    socketRef.current?.disconnect();
    socketRef.current = null;
    setIsConnected(false);
  }, []);

  const emit = useCallback((event: string, data?: unknown) => {
    socketRef.current?.emit(event, data);
  }, []);

  const on = useCallback(
    (event: string, handler: (...args: unknown[]) => void) => {
      socketRef.current?.on(event, handler);
      return () => {
        socketRef.current?.off(event, handler);
      };
    },
    [],
  );

  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
    };
  }, []);

  return {
    socket: socketRef.current,
    isConnected,
    connect,
    disconnect,
    emit,
    on,
  };
}

// ============================================================================
// Components
// ============================================================================

// Icons
const BookIcon = () => (
  <svg
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
  </svg>
);

const ChatIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </svg>
);

const SearchIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.35-4.35" />
  </svg>
);

const ArrowLeftIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="m15 18-6-6 6-6" />
  </svg>
);

const SendIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="m22 2-7 20-4-9-9-4Z" />
    <path d="M22 2 11 13" />
  </svg>
);

const LogoutIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <polyline points="16 17 21 12 16 7" />
    <line x1="21" x2="9" y1="12" y2="12" />
  </svg>
);

// Layout Component
function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [showDropdown, setShowDropdown] = useState(false);

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const getInitials = (firstName: string, lastName: string) => {
    return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
  };

  return (
    <div className="app-layout">
      <nav className="navbar">
        <div className="navbar-content">
          <Link to="/dashboard" className="navbar-brand">
            <BookIcon />
            EduLibrary
          </Link>
          <div className="navbar-links">
            <Link
              to="/dashboard"
              className={`nav-link ${location.pathname === "/dashboard" ? "active" : ""}`}
            >
              <DashboardIcon /> Dashboard
            </Link>
            <Link
              to="/books"
              className={`nav-link ${location.pathname.startsWith("/book") ? "active" : ""}`}
            >
              <BookIcon /> Books
            </Link>
            <Link
              to="/chat"
              className={`nav-link ${location.pathname === "/chat" ? "active" : ""}`}
            >
              <ChatIcon /> Chat
            </Link>
            {user && (
              <div className="user-menu">
                <div
                  className="user-menu-trigger"
                  onClick={() => setShowDropdown(!showDropdown)}
                >
                  <div className="user-avatar">
                    {getInitials(user.firstName, user.lastName)}
                  </div>
                  <div className="user-info">
                    <div className="user-name">
                      {user.firstName} {user.lastName}
                    </div>
                    <div className="user-role">{user.role}</div>
                  </div>
                </div>
                {showDropdown && (
                  <div className="user-dropdown">
                    <button
                      className="user-dropdown-item danger"
                      onClick={handleLogout}
                    >
                      <LogoutIcon /> Logout
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </nav>
      <main className="main-content">{children}</main>
      <footer className="footer">
        <p>© 2024 EduLibrary. Built for students and teachers.</p>
      </footer>
      {/* Floating Chat Widget - visible on all pages */}
      <FloatingChatWidget />
    </div>
  );
}

// Protected Route
function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="loading-overlay">
        <div className="loading-content">
          <div className="loading-spinner" />
          <p>Loading...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

// Book Card
function BookCard({ book, onClick }: { book: Book; onClick: () => void }) {
  return (
    <div className="book-card" onClick={onClick}>
      <div className="book-cover">
        {book.coverImage ? (
          <img src={book.coverImage} alt={book.title} />
        ) : (
          <div className="book-cover-placeholder">📚</div>
        )}
      </div>
      <div className="book-info">
        <h3 className="book-title">{book.title}</h3>
        <p className="book-author">by {book.author}</p>
        <div className="book-meta">
          <span className="book-category">{book.category}</span>
          <span
            className={`book-availability ${book.availableCopies > 0 ? "available" : "unavailable"}`}
          >
            {book.availableCopies > 0
              ? `${book.availableCopies} available`
              : "Unavailable"}
          </span>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Pages
// ============================================================================

// Login Page
function LoginPage() {
  const { login, register, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [isRegister, setIsRegister] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    email: "",
    password: "",
    firstName: "",
    lastName: "",
  });

  useEffect(() => {
    if (isAuthenticated) {
      navigate("/dashboard");
    }
  }, [isAuthenticated, navigate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (isRegister) {
        await register(formData);
      } else {
        await login({ email: formData.email, password: formData.password });
      }
      navigate("/dashboard");
    } catch (err: unknown) {
      const error = err as { message?: string };
      setError(error.message || "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div className="auth-header">
          <div className="auth-logo">📚</div>
          <h1 className="auth-title">
            {isRegister ? "Create Account" : "Welcome Back"}
          </h1>
          <p className="auth-subtitle">
            {isRegister ? "Join EduLibrary today" : "Sign in to your account"}
          </p>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          {isRegister && (
            <>
              <div className="form-group">
                <label className="form-label">First Name</label>
                <input
                  type="text"
                  className="form-input"
                  value={formData.firstName}
                  onChange={(e) =>
                    setFormData({ ...formData, firstName: e.target.value })
                  }
                  required
                  placeholder="Enter your first name"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Last Name</label>
                <input
                  type="text"
                  className="form-input"
                  value={formData.lastName}
                  onChange={(e) =>
                    setFormData({ ...formData, lastName: e.target.value })
                  }
                  required
                  placeholder="Enter your last name"
                />
              </div>
            </>
          )}
          <div className="form-group">
            <label className="form-label">Email</label>
            <input
              type="email"
              className="form-input"
              value={formData.email}
              onChange={(e) =>
                setFormData({ ...formData, email: e.target.value })
              }
              required
              placeholder="Enter your email"
            />
          </div>
          <div className="form-group">
            <label className="form-label">Password</label>
            <input
              type="password"
              className="form-input"
              value={formData.password}
              onChange={(e) =>
                setFormData({ ...formData, password: e.target.value })
              }
              required
              placeholder="Enter your password"
            />
          </div>
          <button
            type="submit"
            className="btn btn-primary btn-lg"
            style={{ width: "100%" }}
            disabled={loading}
          >
            {loading ? (
              <span className="loading-spinner" />
            ) : isRegister ? (
              "Create Account"
            ) : (
              "Sign In"
            )}
          </button>
        </form>

        <div className="auth-toggle">
          {isRegister ? "Already have an account?" : "Don't have an account?"}
          <button
            className="auth-toggle-link"
            onClick={() => setIsRegister(!isRegister)}
            style={{ background: "none", border: "none", cursor: "pointer" }}
          >
            {isRegister ? "Sign In" : "Sign Up"}
          </button>
        </div>
      </div>
    </div>
  );
}

// Books Page
function BooksPage() {
  const navigate = useNavigate();
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const fetchBooks = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiClient.getBooks({
        page,
        search,
        category: category || undefined,
      });
      setBooks(result.items);
      setTotalPages(result.totalPages);
    } catch (error) {
      console.error("Failed to fetch books:", error);
    } finally {
      setLoading(false);
    }
  }, [page, search, category]);

  useEffect(() => {
    fetchBooks();
  }, [fetchBooks]);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchBooks();
  };

  const categories = [
    "Fiction",
    "Non-Fiction",
    "Science",
    "Technology",
    "History",
    "Biography",
    "Education",
  ];

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Library Books</h1>
        <p className="page-subtitle">
          Browse and borrow books from our collection
        </p>
      </div>

      <form className="search-bar" onSubmit={handleSearch}>
        <div className="search-input-wrapper">
          <SearchIcon />
          <input
            type="text"
            className="search-input"
            placeholder="Search books by title or author..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="filter-select"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        <button type="submit" className="btn btn-primary">
          Search
        </button>
      </form>

      {loading ? (
        <div
          className="loading-content"
          style={{ padding: "4rem", textAlign: "center" }}
        >
          <div className="loading-spinner" />
        </div>
      ) : books.length === 0 ? (
        <div className="empty-state">
          <h3>No books found</h3>
          <p>Try adjusting your search or filters</p>
        </div>
      ) : (
        <>
          <div className="book-grid">
            {books.map((book) => (
              <BookCard
                key={book.id}
                book={book}
                onClick={() => navigate(`/books/${book.id}`)}
              />
            ))}
          </div>

          {totalPages > 1 && (
            <div className="pagination">
              <button
                className="pagination-btn"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                const pageNum = i + 1;
                return (
                  <button
                    key={pageNum}
                    className={`pagination-btn ${page === pageNum ? "active" : ""}`}
                    onClick={() => setPage(pageNum)}
                  >
                    {pageNum}
                  </button>
                );
              })}
              <button
                className="pagination-btn"
                disabled={page === totalPages}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// Book Detail Page
function BookDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [book, setBook] = useState<Book | null>(null);
  const [borrows, setBorrows] = useState<Borrow[]>([]);
  const [loading, setLoading] = useState(true);
  const [borrowing, setBorrowing] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    const fetchData = async () => {
      if (!id) return;
      try {
        const [bookData, borrowsData] = await Promise.all([
          apiClient.getBook(id),
          apiClient.getMyBorrows(),
        ]);
        setBook(bookData);
        setBorrows(borrowsData);
      } catch (error) {
        console.error("Failed to fetch book:", error);
        setError("Failed to load book details");
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [id]);

  const activeBorrow = borrows.find((b) => b.bookId === id && !b.returnedAt);

  const handleBorrow = async () => {
    if (!id || !book) return;
    setBorrowing(true);
    setError("");
    try {
      await apiClient.borrowBook(id);
      setSuccess("Book borrowed successfully!");
      const [updatedBook, updatedBorrows] = await Promise.all([
        apiClient.getBook(id),
        apiClient.getMyBorrows(),
      ]);
      setBook(updatedBook);
      setBorrows(updatedBorrows);
    } catch (err: unknown) {
      const error = err as { message?: string };
      setError(error.message || "Failed to borrow book");
    } finally {
      setBorrowing(false);
    }
  };

  const handleReturn = async () => {
    if (!activeBorrow) return;
    setBorrowing(true);
    setError("");
    try {
      await apiClient.returnBook(activeBorrow.id);
      setSuccess("Book returned successfully!");
      const [updatedBook, updatedBorrows] = await Promise.all([
        apiClient.getBook(id!),
        apiClient.getMyBorrows(),
      ]);
      setBook(updatedBook);
      setBorrows(updatedBorrows);
    } catch (err: unknown) {
      const error = err as { message?: string };
      setError(error.message || "Failed to return book");
    } finally {
      setBorrowing(false);
    }
  };

  if (loading) {
    return (
      <div
        className="loading-content"
        style={{ padding: "4rem", textAlign: "center" }}
      >
        <div className="loading-spinner" />
      </div>
    );
  }

  if (!book) {
    return (
      <div className="empty-state">
        <h3>Book not found</h3>
        <p>The book you're looking for doesn't exist</p>
        <button className="btn btn-primary" onClick={() => navigate("/books")}>
          Back to Books
        </button>
      </div>
    );
  }

  return (
    <div>
      <Link to="/books" className="back-link">
        <ArrowLeftIcon /> Back to Books
      </Link>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="book-detail">
        <div className="book-detail-cover">
          {book.coverImage ? (
            <img src={book.coverImage} alt={book.title} />
          ) : (
            <div
              className="book-cover-placeholder"
              style={{ fontSize: "5rem" }}
            >
              📚
            </div>
          )}
        </div>

        <div className="book-detail-info">
          <div>
            <h1 className="book-detail-title">{book.title}</h1>
            <p className="book-detail-author">by {book.author}</p>
          </div>

          <div className="book-detail-meta">
            <div className="meta-item">
              <span className="book-category">{book.category}</span>
            </div>
            {book.publishedYear && (
              <div className="meta-item">
                <span>Published: {book.publishedYear}</span>
              </div>
            )}
            {book.publisher && (
              <div className="meta-item">
                <span>Publisher: {book.publisher}</span>
              </div>
            )}
            <div className="meta-item">
              <span>ISBN: {book.isbn}</span>
            </div>
          </div>

          <div
            className={`book-availability ${book.availableCopies > 0 ? "available" : "unavailable"}`}
          >
            {book.availableCopies} of {book.totalCopies} copies available
          </div>

          {book.description && (
            <div className="book-description">
              <h3
                style={{ marginBottom: "0.5rem", color: "var(--text-primary)" }}
              >
                Description
              </h3>
              <p>{book.description}</p>
            </div>
          )}

          <div className="book-actions">
            {activeBorrow ? (
              <>
                <div className="badge badge-success">
                  Due: {new Date(activeBorrow.dueDate).toLocaleDateString()}
                </div>
                <button
                  className="btn btn-secondary"
                  onClick={handleReturn}
                  disabled={borrowing}
                >
                  {borrowing ? (
                    <span className="loading-spinner" />
                  ) : (
                    "Return Book"
                  )}
                </button>
              </>
            ) : (
              <button
                className="btn btn-primary"
                onClick={handleBorrow}
                disabled={borrowing || book.availableCopies === 0}
              >
                {borrowing ? (
                  <span className="loading-spinner" />
                ) : (
                  "Borrow Book"
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// Dashboard Icons
const DashboardIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="3" y="3" width="7" height="7" />
    <rect x="14" y="3" width="7" height="7" />
    <rect x="14" y="14" width="7" height="7" />
    <rect x="3" y="14" width="7" height="7" />
  </svg>
);

const ClockIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="12" r="10" />
    <polyline points="12 6 12 12 16 14" />
  </svg>
);

const TrendingUpIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
    <polyline points="17 6 23 6 23 12" />
  </svg>
);

const MinimizeIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);

const CloseIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

// Dashboard Page
function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState({
    borrowedBooks: 0,
    dueSoon: 0,
    totalBorrows: 0,
  });
  const [recentBorrows, setRecentBorrows] = useState<Borrow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        const borrows = await apiClient.getMyBorrows();
        const activeBorrows = borrows.filter((b) => !b.returnedAt);
        const now = new Date();
        const threeDaysFromNow = new Date(
          now.getTime() + 3 * 24 * 60 * 60 * 1000,
        );

        const dueSoon = activeBorrows.filter((b) => {
          const dueDate = new Date(b.dueDate);
          return dueDate <= threeDaysFromNow && dueDate >= now;
        });

        setStats({
          borrowedBooks: activeBorrows.length,
          dueSoon: dueSoon.length,
          totalBorrows: borrows.length,
        });
        setRecentBorrows(borrows.slice(0, 5));
      } catch (error) {
        console.error("Failed to fetch dashboard data:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, []);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good Morning";
    if (hour < 18) return "Good Afternoon";
    return "Good Evening";
  };

  if (loading) {
    return (
      <div
        className="loading-content"
        style={{ padding: "4rem", textAlign: "center" }}
      >
        <div className="loading-spinner" />
      </div>
    );
  }

  return (
    <div className="dashboard">
      <div className="dashboard-header">
        <div className="dashboard-welcome">
          <h1 className="dashboard-greeting">
            {getGreeting()}, {user?.firstName}! 👋
          </h1>
          <p className="dashboard-subtitle">
            Here's what's happening with your library account today.
          </p>
        </div>
      </div>

      <div className="dashboard-stats">
        <div className="stat-card">
          <div className="stat-icon books">
            <BookIcon />
          </div>
          <div className="stat-info">
            <span className="stat-value">{stats.borrowedBooks}</span>
            <span className="stat-label">Books Borrowed</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon warning">
            <ClockIcon />
          </div>
          <div className="stat-info">
            <span className="stat-value">{stats.dueSoon}</span>
            <span className="stat-label">Due Soon</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon success">
            <TrendingUpIcon />
          </div>
          <div className="stat-info">
            <span className="stat-value">{stats.totalBorrows}</span>
            <span className="stat-label">Total Borrows</span>
          </div>
        </div>
      </div>

      <div className="dashboard-grid">
        <div className="dashboard-card">
          <div className="card-header">
            <h3>Quick Actions</h3>
          </div>
          <div className="quick-actions">
            <button
              className="quick-action-btn"
              onClick={() => navigate("/books")}
            >
              <BookIcon />
              <span>Browse Books</span>
            </button>
            <button
              className="quick-action-btn"
              onClick={() => navigate("/chat")}
            >
              <ChatIcon />
              <span>Open Chat</span>
            </button>
          </div>
        </div>

        <div className="dashboard-card">
          <div className="card-header">
            <h3>Recent Activity</h3>
          </div>
          <div className="activity-list">
            {recentBorrows.length === 0 ? (
              <p className="no-activity">No recent activity</p>
            ) : (
              recentBorrows.map((borrow) => (
                <div key={borrow.id} className="activity-item">
                  <div className="activity-icon">📚</div>
                  <div className="activity-details">
                    <span className="activity-title">
                      {borrow.returnedAt ? "Returned" : "Borrowed"} a book
                    </span>
                    <span className="activity-time">
                      {new Date(borrow.borrowedAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// Floating Chat Widget
function FloatingChatWidget() {
  const { user } = useAuth();
  const { connect, disconnect, emit, on, isConnected } = useSocket();
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [activeRoom, setActiveRoom] = useState<string>("general");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const rooms = [
    { id: "general", name: "General" },
    { id: "help", name: "Help" },
    { id: "teachers", name: "Teachers" },
  ];

  useEffect(() => {
    const token = apiClient.getAccessToken();
    if (token) {
      connect(token);
    }

    return () => {
      disconnect();
    };
  }, [connect, disconnect]);

  useEffect(() => {
    if (!isConnected) return;

    emit("join_room", { roomId: activeRoom });

    const unsubMessage = on("new_message", (data: unknown) => {
      const message = data as ChatMessage;
      if (message.roomId === activeRoom) {
        setMessages((prev) => [...prev, message]);
        if (!isOpen && message.senderId !== user?.id) {
          setUnreadCount((prev) => prev + 1);
        }
      }
    });

    return () => {
      emit("leave_room", { roomId: activeRoom });
      unsubMessage();
    };
  }, [isConnected, activeRoom, emit, on, isOpen, user?.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSendMessage = (e: FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !user) return;

    emit("send_message", {
      roomId: activeRoom,
      content: newMessage.trim(),
    });

    setNewMessage("");
  };

  const toggleChat = () => {
    setIsOpen(!isOpen);
    setIsMinimized(false);
    if (!isOpen) {
      setUnreadCount(0);
    }
  };

  const switchRoom = (roomId: string) => {
    if (roomId !== activeRoom) {
      setMessages([]);
      setActiveRoom(roomId);
    }
  };

  return (
    <div className="floating-chat">
      {/* Chat Button */}
      <button
        className={`chat-fab ${isOpen ? "active" : ""}`}
        onClick={toggleChat}
        aria-label="Toggle chat"
      >
        {isOpen ? (
          <CloseIcon />
        ) : (
          <>
            <ChatIcon />
            {unreadCount > 0 && (
              <span className="chat-fab-badge">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </>
        )}
      </button>

      {/* Chat Panel */}
      {isOpen && (
        <div className={`chat-widget ${isMinimized ? "minimized" : ""}`}>
          <div className="chat-widget-header">
            <div className="chat-widget-title">
              <ChatIcon />
              <span>Chat</span>
              <span
                className={`connection-status ${isConnected ? "connected" : ""}`}
              >
                {isConnected ? "●" : "○"}
              </span>
            </div>
            <div className="chat-widget-actions">
              <button
                className="widget-action-btn"
                onClick={() => setIsMinimized(!isMinimized)}
                aria-label={isMinimized ? "Expand" : "Minimize"}
              >
                <MinimizeIcon />
              </button>
            </div>
          </div>

          {!isMinimized && (
            <>
              {/* Room Tabs */}
              <div className="chat-widget-tabs">
                {rooms.map((room) => (
                  <button
                    key={room.id}
                    className={`chat-tab ${activeRoom === room.id ? "active" : ""}`}
                    onClick={() => switchRoom(room.id)}
                  >
                    {room.name}
                  </button>
                ))}
              </div>

              {/* Messages */}
              <div className="chat-widget-messages">
                {messages.length === 0 ? (
                  <div className="chat-widget-empty">
                    <p>No messages yet</p>
                    <p>Start the conversation!</p>
                  </div>
                ) : (
                  messages.map((message) => (
                    <div
                      key={message.id}
                      className={`widget-message ${message.senderId === user?.id ? "sent" : "received"}`}
                    >
                      {message.senderId !== user?.id && (
                        <div className="widget-message-sender">
                          {message.senderName}
                        </div>
                      )}
                      <div className="widget-message-content">
                        {message.content}
                      </div>
                      <div className="widget-message-time">
                        {new Date(message.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    </div>
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Input */}
              <form className="chat-widget-input" onSubmit={handleSendMessage}>
                <input
                  type="text"
                  placeholder="Type a message..."
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  disabled={!isConnected}
                />
                <button
                  type="submit"
                  disabled={!isConnected || !newMessage.trim()}
                  aria-label="Send message"
                >
                  <SendIcon />
                </button>
              </form>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// Chat Page (Full Page Version)
function ChatPage() {
  const { user } = useAuth();
  const { connect, disconnect, emit, on, isConnected } = useSocket();
  const [rooms] = useState<ChatRoom[]>([
    {
      id: "general",
      name: "General Discussion",
      participants: [],
      unreadCount: 0,
    },
    { id: "help", name: "Help & Support", participants: [], unreadCount: 0 },
    {
      id: "teachers",
      name: "Teacher Lounge",
      participants: [],
      unreadCount: 0,
    },
  ]);
  const [activeRoom, setActiveRoom] = useState<string>("general");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const token = apiClient.getAccessToken();
    if (token) {
      connect(token);
    }

    return () => {
      disconnect();
    };
  }, [connect, disconnect]);

  useEffect(() => {
    if (!isConnected) return;

    emit("join_room", { roomId: activeRoom });

    const unsubMessage = on("new_message", (data: unknown) => {
      const message = data as ChatMessage;
      if (message.roomId === activeRoom) {
        setMessages((prev) => [...prev, message]);
      }
    });

    const unsubTyping = on("user_typing", (data: unknown) => {
      const typingData = data as {
        userId: string;
        userName: string;
        roomId: string;
      };
      if (typingData.roomId === activeRoom && typingData.userId !== user?.id) {
        setTypingUsers((prev) =>
          prev.includes(typingData.userName)
            ? prev
            : [...prev, typingData.userName],
        );
        setTimeout(() => {
          setTypingUsers((prev) =>
            prev.filter((u) => u !== typingData.userName),
          );
        }, 3000);
      }
    });

    return () => {
      emit("leave_room", { roomId: activeRoom });
      unsubMessage();
      unsubTyping();
    };
  }, [isConnected, activeRoom, emit, on, user?.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSendMessage = (e: FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !user) return;

    emit("send_message", {
      roomId: activeRoom,
      content: newMessage.trim(),
    });

    setNewMessage("");
  };

  const handleTyping = () => {
    emit("typing", { roomId: activeRoom });

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    typingTimeoutRef.current = setTimeout(() => {
      // Stop typing indicator
    }, 2000);
  };

  const switchRoom = (roomId: string) => {
    if (roomId !== activeRoom) {
      setMessages([]);
      setActiveRoom(roomId);
    }
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Chat</h1>
        <p className="page-subtitle">
          Connect with teachers and fellow students
        </p>
      </div>

      <div className="chat-container">
        <aside className="chat-sidebar">
          <div className="chat-sidebar-header">
            <h3 className="chat-sidebar-title">Chat Rooms</h3>
          </div>
          <div className="chat-room-list">
            {rooms.map((room) => (
              <div
                key={room.id}
                className={`chat-room-item ${activeRoom === room.id ? "active" : ""}`}
                onClick={() => switchRoom(room.id)}
              >
                <div className="chat-room-name">{room.name}</div>
                {room.lastMessage && (
                  <div className="chat-room-preview">
                    {room.lastMessage.content}
                  </div>
                )}
                {room.unreadCount > 0 && (
                  <span className="chat-room-unread">{room.unreadCount}</span>
                )}
              </div>
            ))}
          </div>
        </aside>

        <div className="chat-main">
          <div className="chat-header">
            <div className="chat-header-info">
              <h3>{rooms.find((r) => r.id === activeRoom)?.name}</h3>
              <p>{isConnected ? "Connected" : "Connecting..."}</p>
            </div>
          </div>

          <div className="chat-messages">
            {messages.length === 0 ? (
              <div className="empty-state" style={{ padding: "2rem" }}>
                <p style={{ color: "var(--text-muted)" }}>
                  No messages yet. Start the conversation!
                </p>
              </div>
            ) : (
              messages.map((message) => (
                <div
                  key={message.id}
                  className={`message ${message.senderId === user?.id ? "sent" : "received"}`}
                >
                  {message.senderId !== user?.id && (
                    <div className="message-sender">{message.senderName}</div>
                  )}
                  <div className="message-content">{message.content}</div>
                  <div className="message-time">
                    {new Date(message.timestamp).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </div>
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

          {typingUsers.length > 0 && (
            <div className="typing-indicator">
              {typingUsers.join(", ")} {typingUsers.length === 1 ? "is" : "are"}{" "}
              typing...
            </div>
          )}

          <form className="chat-input-area" onSubmit={handleSendMessage}>
            <input
              type="text"
              className="chat-input"
              placeholder="Type a message..."
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              onKeyDown={handleTyping}
              disabled={!isConnected}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!isConnected || !newMessage.trim()}
            >
              <SendIcon />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// App Component
// ============================================================================
function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Layout>
                  <DashboardPage />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/books"
            element={
              <ProtectedRoute>
                <Layout>
                  <BooksPage />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/books/:id"
            element={
              <ProtectedRoute>
                <Layout>
                  <BookDetailPage />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/chat"
            element={
              <ProtectedRoute>
                <Layout>
                  <ChatPage />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
