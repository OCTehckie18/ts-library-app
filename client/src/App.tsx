import {
  useState,
  useEffect,
  createContext,
  useContext,
  useCallback,
  useRef,
  type ReactNode,
  type FormEvent,
  type ChangeEvent,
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
interface AuthTokens { accessToken: string; refreshToken: string }
interface LoginCredentials { email: string; password: string }
interface RegisterData { email: string; password: string; firstName: string; lastName: string; role?: string }

interface Book {
  id: string;
  title: string;
  author: string;
  isbn: string;
  description?: string;
  category: string;
  totalCopies: number;
  availableCopies: number;
  // ELibrary fields
  bookId?: string;
  pdfUrl?: string;
  uploadedBy?: string;
  downloadAllowed?: boolean;
  fileSize?: number;
  pageCount?: number;
  maxBorrowDays?: number;
}

interface Borrow {
  id: string;
  bookId: string;
  userId: string;
  borrowDate: string;
  dueDate: string;
  returnDate?: string;
  status: string;
  durationDays: number;
  autoExpired: boolean;
  msRemaining?: number;
  book?: Book;
}

interface BookMention {
  bookId: string;
  bookMongoId: string;
  title: string;
  author: string;
  category: string;
  pdfUrl?: string;
}

interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  content: string;
  timestamp: string;
  read: boolean;
  bookMention?: BookMention;
}

interface ChatRoom {
  id: string;
  name: string;
  participants: string[];
  lastMessage?: ChatMessage;
  unreadCount: number;
}

interface DownloadRequest {
  id: string;
  bookId: string;
  book?: Book;
  requesterId: string;
  uploaderId: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  createdAt: string;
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
  private csrfToken: string | null = null;
  private onAuthError?: () => void;

  constructor(baseUrl: string = API_URL) {
    this.baseUrl = baseUrl;
    this.loadTokens();
  }

  private async ensureCsrfToken() {
    if (!this.csrfToken) {
      try {
        const res = await fetch(`${this.baseUrl}/api/csrf-token`, { credentials: "include" });
        if (res.ok) {
          const data = await res.json();
          this.csrfToken = data.csrfToken;
        }
      } catch (e) {
        console.error("Failed to fetch CSRF token", e);
      }
    }
  }

  private loadTokens() {
    this.accessToken = localStorage.getItem("accessToken");
    this.refreshToken = localStorage.getItem("refreshToken");
  }

  setTokens(tokens: AuthTokens) {
    this.accessToken = tokens.accessToken;
    this.refreshToken = tokens.refreshToken;
    localStorage.setItem("accessToken", tokens.accessToken);
    localStorage.setItem("refreshToken", tokens.refreshToken);
  }

  clearTokens() {
    this.accessToken = null;
    this.refreshToken = null;
    localStorage.removeItem("accessToken");
    localStorage.removeItem("refreshToken");
  }

  getAccessToken() { return this.accessToken; }
  setOnAuthError(cb: () => void) { this.onAuthError = cb; }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;

    // Ensure CSRF token is present for non-GET requests
    const method = options.method || "GET";
    if (method !== "GET" && method !== "HEAD") {
      await this.ensureCsrfToken();
      // Read latest rotated token from cookie explicitly
      const match = document.cookie.match(new RegExp('(^| )csrf-token=([^;]+)'));
      if (match) this.csrfToken = match[2];
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(this.csrfToken ? { "X-CSRF-Token": this.csrfToken } : {}),
      ...(options.headers as Record<string, string>),
    };
    if (this.accessToken) headers["Authorization"] = `Bearer ${this.accessToken}`;

    let response = await fetch(url, { ...options, headers, credentials: "include" });

    if (response.status === 403) {
      const clone = response.clone();
      try {
        const err = await clone.json();
        if (err?.error === "CSRF validation failed") {
          this.csrfToken = null;
          await this.ensureCsrfToken();
          headers["X-CSRF-Token"] = this.csrfToken || "";
          response = await fetch(url, { ...options, headers, credentials: "include" });
        }
      } catch (e) { }
    }

    if (response.status === 401 && this.refreshToken) {
      const refreshed = await this.tryRefreshToken();
      if (refreshed) {
        headers["Authorization"] = `Bearer ${this.accessToken}`;
        response = await fetch(url, { ...options, headers, credentials: "include" });
      } else {
        this.clearTokens();
        this.onAuthError?.();
        throw new Error("Session expired. Please login again.");
      }
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: { message: response.statusText } }));
      throw new Error(errorData?.error?.message || errorData?.message || response.statusText);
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
      return true;
    } catch { return false; }
  }

  async register(data: RegisterData): Promise<{ user: User; tokens: AuthTokens }> {
    const response = await this.request<{ success: boolean; data: { user: User; tokens: AuthTokens } }>("/api/auth/register", { method: "POST", body: JSON.stringify(data) });
    this.setTokens(response.data.tokens);
    return response.data;
  }

  async login(credentials: LoginCredentials): Promise<{ user: User; tokens: AuthTokens }> {
    const response = await this.request<{ success: boolean; data: { user: User; tokens: AuthTokens } }>("/api/auth/login", { method: "POST", body: JSON.stringify(credentials) });
    this.setTokens(response.data.tokens);
    return response.data;
  }

  async logout() { this.clearTokens(); }

  async getMe(): Promise<User> {
    const response = await this.request<{ success: boolean; data: { user: any } }>("/api/auth/me");
    const user = response.data.user;
    return { id: user._id, email: user.email, firstName: user.firstName, lastName: user.lastName, role: user.role, department: user.department, createdAt: new Date().toISOString() };
  }

  async getUsers(): Promise<User[]> {
    const response = await this.request<{ success: boolean; data: { users: any[] } }>("/api/auth/users");
    return response.data.users.map(user => ({
      id: user._id, email: user.email, firstName: user.firstName, lastName: user.lastName, role: user.role, department: user.department, createdAt: new Date().toISOString()
    }));
  }

  async getChatHistory(roomId: string): Promise<ChatMessage[]> {
    const response = await this.request<{ success: boolean; data: any[] }>(`/api/chat/rooms/${roomId}/messages`);
    return response.data.map(m => ({
      id: m._id || m.id,
      roomId: m.roomId || roomId,
      senderId: m.senderId,
      senderName: m.senderName || "",
      content: m.content,
      timestamp: m.createdAt || m.timestamp,
      read: !!m.readAt,
      bookMention: m.bookMention,
    })).reverse();
  }

  private async graphql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
    const result = await this.request<{ data: T; errors?: Array<{ message: string }> }>("/graphql", { method: "POST", body: JSON.stringify({ query, variables }) });
    if (result.errors?.length) throw new Error(result.errors[0].message);
    return result.data;
  }

  async getBooks(params?: { page?: number; pageSize?: number; search?: string; category?: string }): Promise<PaginatedResponse<Book>> {
    const { page = 1, pageSize = 12, search, category } = params || {};
    const query = `query GetBooks($page:Int,$limit:Int,$search:String,$category:String){books(page:$page,limit:$limit,search:$search,category:$category){data{id title author isbn description category totalCopies availableCopies bookId pdfUrl uploadedBy downloadAllowed fileSize maxBorrowDays}pagination{page limit total totalPages hasNext hasPrev}}}`;
    const result = await this.graphql<{ books: { data: Book[]; pagination: any } }>(query, { page, limit: pageSize, search: search || null, category: category || null });
    return { items: result.books.data, total: result.books.pagination.total, page: result.books.pagination.page, pageSize: result.books.pagination.limit, totalPages: result.books.pagination.totalPages };
  }

  async getBook(id: string): Promise<Book> {
    const query = `query GetBook($id:ID!){book(id:$id){id title author isbn description category totalCopies availableCopies bookId pdfUrl uploadedBy downloadAllowed fileSize pageCount maxBorrowDays}}`;
    const result = await this.graphql<{ book: Book }>(query, { id });
    return result.book;
  }

  async getBookByBookId(bookId: string): Promise<Book | null> {
    const query = `query GetBookByBookId($bookId:String!){bookByBookId(bookId:$bookId){id title author isbn description category totalCopies availableCopies bookId pdfUrl uploadedBy downloadAllowed fileSize pageCount maxBorrowDays}}`;
    const result = await this.graphql<{ bookByBookId: Book | null }>(query, { bookId });
    return result.bookByBookId;
  }

  async getMyActiveBorrows(): Promise<Borrow[]> {
    const query = `query{myActiveBorrows{id bookId userId borrowDate dueDate returnDate status durationDays autoExpired msRemaining book{id title author bookId pdfUrl category}}}`;
    const result = await this.graphql<{ myActiveBorrows: Borrow[] }>(query);
    return result.myActiveBorrows;
  }

  async getMyBorrows(): Promise<Borrow[]> {
    const query = `query{myBorrows{data{id bookId userId borrowDate dueDate returnDate status durationDays autoExpired msRemaining book{id title author bookId pdfUrl category}}pagination{total}}}`;
    const result = await this.graphql<{ myBorrows: { data: Borrow[] } }>(query);
    return result.myBorrows.data;
  }

  async borrowBook(bookId: string, durationDays: number): Promise<Borrow> {
    const mutation = `mutation BorrowBook($bookId:ID!,$durationDays:Int!){borrowBook(bookId:$bookId,durationDays:$durationDays){id bookId userId borrowDate dueDate status durationDays autoExpired msRemaining}}`;
    const result = await this.graphql<{ borrowBook: Borrow }>(mutation, { bookId, durationDays });
    return result.borrowBook;
  }

  async returnBook(borrowId: string): Promise<Borrow> {
    const mutation = `mutation ReturnBook($borrowId:ID!){returnBook(borrowId:$borrowId){id bookId userId borrowDate dueDate returnDate status}}`;
    const result = await this.graphql<{ returnBook: Borrow }>(mutation, { borrowId });
    return result.returnBook;
  }

  async requestDownload(bookId: string): Promise<DownloadRequest> {
    const mutation = `mutation RequestDownload($bookId:ID!){requestDownload(bookId:$bookId){id bookId requesterId uploaderId status createdAt book{id title author bookId}}}`;
    const result = await this.graphql<{ requestDownload: DownloadRequest }>(mutation, { bookId });
    return result.requestDownload;
  }

  async respondDownload(requestId: string, approve: boolean): Promise<DownloadRequest> {
    const mutation = `mutation RespondDownload($requestId:ID!,$approve:Boolean!){respondDownload(requestId:$requestId,approve:$approve){id status respondedAt}}`;
    const result = await this.graphql<{ respondDownload: DownloadRequest }>(mutation, { requestId, approve });
    return result.respondDownload;
  }

  async getPendingDownloadRequests(): Promise<DownloadRequest[]> {
    const query = `query{pendingDownloadRequests{id bookId requesterId uploaderId status createdAt book{id title author bookId}}}`;
    const result = await this.graphql<{ pendingDownloadRequests: DownloadRequest[] }>(query);
    return result.pendingDownloadRequests;
  }

  async setDownloadPermission(bookId: string, allowed: boolean): Promise<Book> {
    const mutation = `mutation SetDownloadPermission($bookId:ID!,$allowed:Boolean!){setDownloadPermission(bookId:$bookId,allowed:$allowed){id downloadAllowed}}`;
    const result = await this.graphql<{ setDownloadPermission: Book }>(mutation, { bookId, allowed });
    return result.setDownloadPermission;
  }

  async uploadPDF(formData: FormData): Promise<{ book: Book; bookId: string; pdfUrl: string }> {
    const url = `${this.baseUrl}/api/upload`;
    const headers: Record<string, string> = {};
    if (this.accessToken) headers["Authorization"] = `Bearer ${this.accessToken}`;
    const response = await fetch(url, { method: "POST", headers, body: formData, credentials: "include" });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err?.error || "Upload failed");
    }
    const data = await response.json();
    return data.data;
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

  const normaliseUser = (u: any): User => ({
    id: u._id || u.id,
    email: u.email,
    firstName: u.firstName,
    lastName: u.lastName,
    role: u.role,
    department: u.department,
    createdAt: new Date().toISOString(),
  });

  useEffect(() => {
    const token = apiClient.getAccessToken();
    if (token) {
      apiClient.getMe().then(setUser).catch(() => apiClient.clearTokens()).finally(() => setIsLoading(false));
    } else { setIsLoading(false); }
    apiClient.setOnAuthError(() => setUser(null));
  }, []);

  const login = async (credentials: LoginCredentials) => {
    const { user } = await apiClient.login(credentials);
    setUser(normaliseUser(user));
  };
  const register = async (data: RegisterData) => {
    const { user } = await apiClient.register(data);
    setUser(normaliseUser(user));
  };
  const logout = () => { apiClient.logout(); setUser(null); };

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: !!user, isLoading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

// ============================================================================
// Socket Context (shared single connection)
// ============================================================================
const WS_URL = import.meta.env.VITE_WS_URL || "http://localhost:3003";

interface SocketContextType {
  isConnected: boolean;
  emit: (event: string, data?: unknown, cb?: (...args: any[]) => void) => void;
  on: (event: string, handler: (...args: any[]) => void) => () => void;
}
const SocketContext = createContext<SocketContextType | null>(null);

function SocketProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const socketRef = useRef<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const listenersRef = useRef<Map<string, Set<(...args: any[]) => void>>>(new Map());

  useEffect(() => {
    const token = apiClient.getAccessToken();
    if (!token) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        setIsConnected(false);
      }
      return;
    }
    if (socketRef.current?.connected) return;

    console.log("SocketProvider: Initializing connection...");
    const sock = io(WS_URL, { auth: { token }, transports: ["websocket", "polling"] });
    socketRef.current = sock;

    sock.on("connect", () => {
      console.log("SocketProvider: Connected!");
      setIsConnected(true);
      // Drain buffered listeners onto the now-live socket
      for (const [event, handlers] of listenersRef.current) {
        for (const handler of handlers) {
          sock.on(event, handler);
        }
      }
    });

    sock.on("connect_error", (err) => {
      console.error("SocketProvider: Connection error:", err.message);
    });

    sock.on("disconnect", (reason) => {
      console.log("SocketProvider: Disconnected:", reason);
      setIsConnected(false);
    });

    sock.on("reconnect", (attempt) => {
      console.log("SocketProvider: Reconnected after", attempt, "attempts");
      for (const [event, handlers] of listenersRef.current) {
        for (const handler of handlers) {
          sock.on(event, handler);
        }
      }
    });

    return () => {
      sock.disconnect();
      socketRef.current = null;
      setIsConnected(false);
    };
  }, [user]); // Re-connect if user changes (e.g. login/logout)

  const emit = useCallback((event: string, data?: unknown, cb?: (...args: any[]) => void) => {
    if (cb) socketRef.current?.emit(event, data, cb);
    else socketRef.current?.emit(event, data);
  }, []);

  const on = useCallback((event: string, handler: (...args: any[]) => void) => {
    if (!listenersRef.current.has(event)) listenersRef.current.set(event, new Set());
    listenersRef.current.get(event)!.add(handler);

    if (socketRef.current?.connected) {
      socketRef.current.on(event, handler);
    }

    return () => {
      listenersRef.current.get(event)?.delete(handler);
      socketRef.current?.off(event, handler);
    };
  }, []);

  return (
    <SocketContext.Provider value={{ isConnected, emit, on }}>
      {children}
    </SocketContext.Provider>
  );
}

function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error("useSocket must be used within SocketProvider");
  return ctx;
}

// ============================================================================
// Icons
// ============================================================================
const BookIcon = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></svg>);
const ChatIcon = () => (<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>);
const SearchIcon = () => (<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" /></svg>);
const ArrowLeftIcon = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>);
const SendIcon = () => (<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></svg>);
const LogoutIcon = () => (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" x2="9" y1="12" y2="12" /></svg>);
const DashboardIcon = () => (<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /></svg>);
const UploadIcon = () => (<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="16 16 12 12 8 16" /><line x1="12" y1="12" x2="12" y2="21" /><path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3" /></svg>);
const EyeIcon = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>);
const DownloadIcon = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="8 17 12 21 16 17" /><line x1="12" y1="12" x2="12" y2="21" /><path d="M20.88 18.09A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.29" /></svg>);
const ClockIcon = () => (<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>);
const MinimizeIcon = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12" /></svg>);
const CloseIcon = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>);
const TrendingUpIcon = () => (<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18" /><polyline points="17 6 23 6 23 12" /></svg>);
const LockIcon = () => (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>);

// ============================================================================
// Countdown Timer Component
// ============================================================================
function BorrowCountdown({ msRemaining, durationDays }: { msRemaining: number; durationDays: number }) {
  const [ms, setMs] = useState(msRemaining);

  useEffect(() => {
    setMs(msRemaining);
    const id = setInterval(() => setMs((prev) => Math.max(0, prev - 1000)), 1000);
    return () => clearInterval(id);
  }, [msRemaining]);

  const totalMs = durationDays * 24 * 60 * 60 * 1000;
  const pctLeft = Math.max(0, ms / totalMs);
  const radius = 28;
  const circ = 2 * Math.PI * radius;
  const dash = circ * pctLeft;

  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  const mins = Math.floor((ms % 3600000) / 60000);

  const isUrgent = days < 1;
  const color = isUrgent ? "#ef4444" : days < 3 ? "#f59e0b" : "#10b981";

  return (
    <div className="borrow-countdown">
      <svg width="70" height="70" viewBox="0 0 70 70">
        <circle cx="35" cy="35" r={radius} fill="none" stroke="var(--bg-secondary)" strokeWidth="5" />
        <circle
          cx="35" cy="35" r={radius}
          fill="none"
          stroke={color}
          strokeWidth="5"
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="round"
          transform="rotate(-90 35 35)"
          style={{ transition: "stroke-dasharray 1s linear" }}
        />
      </svg>
      <div className="countdown-text" style={{ color }}>
        {ms === 0 ? "Expired" : days > 0 ? `${days}d ${hours}h` : `${hours}h ${mins}m`}
      </div>
    </div>
  );
}

// ============================================================================
// Book Mention Card (in Chat)
// ============================================================================
function BookMentionCard({ mention }: { mention: BookMention }) {
  const navigate = useNavigate();
  return (
    <div className="book-mention-card" onClick={() => mention.bookMongoId && navigate(`/library/${mention.bookMongoId}/read`)}>
      <div className="book-mention-icon">📖</div>
      <div className="book-mention-info">
        <div className="book-mention-id">{mention.bookId}</div>
        <div className="book-mention-title">{mention.title}</div>
        <div className="book-mention-author">by {mention.author} · {mention.category}</div>
      </div>
      <div className="book-mention-action">
        <EyeIcon /> Read
      </div>
    </div>
  );
}

// ============================================================================
// PDF Viewer Page
// ============================================================================
function PDFReaderPage() {
  const { bookId } = useParams<{ bookId: string }>();
  const navigate = useNavigate();
  const [book, setBook] = useState<Book | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [numPages, setNumPages] = useState<number | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [scale, setScale] = useState(1.3);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pdfDocRef = useRef<any>(null);
  const renderTaskRef = useRef<any>(null);

  useEffect(() => {
    if (!bookId) return;
    apiClient.getBook(bookId).then(setBook).catch(() => setError("Book not found")).finally(() => setLoading(false));
  }, [bookId]);

  useEffect(() => {
    if (!book?.pdfUrl) return;
    // CDN-hosted PDF.js worker
    const pdfjsLib = (window as any).pdfjsLib;
    if (!pdfjsLib) {
      setError("PDF.js is not loaded. Check your internet connection.");
      return;
    }
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

    const pdfUrl = book.pdfUrl.startsWith("http") ? book.pdfUrl : `${API_URL}${book.pdfUrl}`;

    pdfjsLib.getDocument({ url: pdfUrl, withCredentials: false })
      .promise.then((doc: any) => {
        pdfDocRef.current = doc;
        setNumPages(doc.numPages);
        renderPage(doc, currentPage);
      })
      .catch(() => setError("Failed to load PDF. The file may be missing."));
  }, [book]);

  useEffect(() => {
    if (pdfDocRef.current) renderPage(pdfDocRef.current, currentPage);
  }, [currentPage, scale]);

  async function renderPage(doc: any, pageNum: number) {
    if (renderTaskRef.current) {
      renderTaskRef.current.cancel();
    }
    const page = await doc.getPage(pageNum);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const viewport = page.getViewport({ scale });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d");
    renderTaskRef.current = page.render({ canvasContext: ctx!, viewport });
    await renderTaskRef.current.promise;
  }

  if (loading) return <div className="pdf-reader-loading"><div className="loading-spinner" /><p>Loading PDF…</p></div>;
  if (error || !book) return (
    <div className="pdf-reader-error">
      <p>❌ {error || "Book not found"}</p>
      <button className="btn btn-primary" onClick={() => navigate(-1)}>Go Back</button>
    </div>
  );
  if (!book.pdfUrl) return (
    <div className="pdf-reader-error">
      <p>📄 No PDF uploaded for this book yet.</p>
      <button className="btn btn-primary" onClick={() => navigate(-1)}>Go Back</button>
    </div>
  );

  return (
    <div className="pdf-reader">
      {/* Toolbar */}
      <div className="pdf-toolbar">
        <button className="pdf-toolbar-btn" onClick={() => navigate(-1)} title="Back"><ArrowLeftIcon /> Back</button>
        <div className="pdf-toolbar-title">
          <BookIcon />
          <span>{book.title}</span>
          {book.bookId && <span className="book-id-badge">{book.bookId}</span>}
        </div>
        <div className="pdf-toolbar-controls">
          <button className="pdf-toolbar-btn" disabled={currentPage <= 1} onClick={() => setCurrentPage((p) => p - 1)}>‹ Prev</button>
          <span className="pdf-page-info">{currentPage} / {numPages ?? "?"}</span>
          <button className="pdf-toolbar-btn" disabled={!!numPages && currentPage >= numPages} onClick={() => setCurrentPage((p) => p + 1)}>Next ›</button>
          <button className="pdf-toolbar-btn" onClick={() => setScale((s) => Math.min(s + 0.2, 3))}>+</button>
          <button className="pdf-toolbar-btn" onClick={() => setScale((s) => Math.max(s - 0.2, 0.5))}>-</button>
          {book.downloadAllowed ? (
            <a className="pdf-toolbar-btn download-active" href={book.pdfUrl} download target="_blank" rel="noreferrer"><DownloadIcon /> Download</a>
          ) : (
            <button className="pdf-toolbar-btn locked" title="Download not allowed by uploader" disabled>
              <LockIcon /> Locked
            </button>
          )}
        </div>
      </div>
      {/* Canvas */}
      <div className="pdf-canvas-container">
        <canvas ref={canvasRef} className="pdf-canvas" />
      </div>
    </div>
  );
}

// ============================================================================
// Upload Page
// ============================================================================
function UploadPage() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({ title: "", author: "", category: "", description: "", isbn: "", maxBorrowDays: "14" });
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<{ bookId: string; bookMongoId: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const categories = ["Fiction", "Non-Fiction", "Science", "Technology", "History", "Biography", "Education", "Mathematics", "Arts", "Language"];

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f?.type === "application/pdf") setFile(f);
    else setError("Only PDF files are accepted.");
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) { setError("Please select a PDF file."); return; }
    setLoading(true); setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", formData.title);
      fd.append("author", formData.author);
      fd.append("category", formData.category);
      if (formData.description) fd.append("description", formData.description);
      if (formData.isbn) fd.append("isbn", formData.isbn);
      fd.append("maxBorrowDays", formData.maxBorrowDays);

      const result = await apiClient.uploadPDF(fd);
      setSuccess({ bookId: result.bookId, bookMongoId: result.book.id || (result.book as any)._id });
    } catch (err: any) {
      setError(err.message || "Upload failed");
    } finally { setLoading(false); }
  };

  if (success) {
    return (
      <div className="upload-success">
        <div className="upload-success-icon">🎉</div>
        <h2>PDF Uploaded Successfully!</h2>
        <div className="book-id-display">
          <span>Your Book ID</span>
          <code>{success.bookId}</code>
          <p>Share this ID with students and teachers using <strong>@{success.bookId}</strong> in chat.</p>
        </div>
        <div className="upload-success-actions">
          <button className="btn btn-primary" onClick={() => navigate(`/library/${success.bookMongoId}/read`)}>Read Now</button>
          <button className="btn btn-secondary" onClick={() => navigate("/library")}>Go to Library</button>
          <button className="btn btn-ghost" onClick={() => { setSuccess(null); setFile(null); setFormData({ title: "", author: "", category: "", description: "", isbn: "", maxBorrowDays: "14" }); }}>Upload Another</button>
        </div>
      </div>
    );
  }

  return (
    <div className="upload-page">
      <div className="page-header">
        <h1 className="page-title">Upload to ELibrary</h1>
        <p className="page-subtitle">Share academic resources with students and teachers</p>
      </div>

      <div className="upload-layout">
        <form className="upload-form" onSubmit={handleSubmit}>
          {error && <div className="alert alert-error">{error}</div>}

          {/* Drop Zone */}
          <div
            className={`pdf-drop-zone ${dragOver ? "drag-active" : ""} ${file ? "has-file" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <input ref={fileInputRef} type="file" accept="application/pdf" style={{ display: "none" }} onChange={(e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; if (f) setFile(f); }} />
            {file ? (
              <>
                <div className="drop-zone-icon">📄</div>
                <div className="drop-zone-filename">{file.name}</div>
                <div className="drop-zone-size">{(file.size / 1024 / 1024).toFixed(2)} MB</div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={(e) => { e.stopPropagation(); setFile(null); }}>Remove</button>
              </>
            ) : (
              <>
                <div className="drop-zone-icon"><UploadIcon /></div>
                <div className="drop-zone-text">Drag & drop your PDF here</div>
                <div className="drop-zone-subtext">or click to browse · Max 100 MB</div>
              </>
            )}
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Title *</label>
              <input className="form-input" required value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} placeholder="Book or document title" />
            </div>
            <div className="form-group">
              <label className="form-label">Author *</label>
              <input className="form-input" required value={formData.author} onChange={(e) => setFormData({ ...formData, author: e.target.value })} placeholder="Author name" />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Category *</label>
              <select className="form-input" required value={formData.category} onChange={(e) => setFormData({ ...formData, category: e.target.value })}>
                <option value="">Select category</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">ISBN (optional)</label>
              <input className="form-input" value={formData.isbn} onChange={(e) => setFormData({ ...formData, isbn: e.target.value })} placeholder="e.g. 978-3-16-148410-0" />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Description (optional)</label>
            <textarea className="form-input form-textarea" rows={3} value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} placeholder="Brief description of the resource…" />
          </div>

          <div className="form-group">
            <label className="form-label">Maximum Borrow Duration: <strong>{formData.maxBorrowDays} days</strong></label>
            <input type="range" min="1" max="21" value={formData.maxBorrowDays} onChange={(e) => setFormData({ ...formData, maxBorrowDays: e.target.value })} className="form-range" />
            <div className="range-labels"><span>1 day</span><span>21 days (max)</span></div>
          </div>

          <button type="submit" className="btn btn-primary btn-lg" style={{ width: "100%" }} disabled={loading || !file}>
            {loading ? <><span className="loading-spinner" /> Uploading…</> : <><UploadIcon /> Upload to Library</>}
          </button>
        </form>

        <div className="upload-info-panel">
          <h3>📚 How It Works</h3>
          <ol className="upload-steps">
            <li><strong>Upload</strong> your PDF — a unique Book ID (e.g. LIB-A4F2XX) is auto-generated.</li>
            <li><strong>Students borrow</strong> the PDF for 1–{formData.maxBorrowDays} days and read it online.</li>
            <li><strong>Share in Chat</strong> using <code>@LIB-XXXXX</code> to mention the book.</li>
            <li><strong>Download</strong> requires your explicit approval per student request.</li>
          </ol>
          <div className="upload-info-tip">
            <LockIcon /> Download is <strong>disabled by default</strong>. You can toggle it from the library page anytime.
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Library Page (browsable grid of all PDFs)
// ============================================================================
function LibraryPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = (e: React.MouseEvent, text: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text);
    setCopiedId(text);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const categories = ["Fiction", "Non-Fiction", "Science", "Technology", "History", "Biography", "Education", "Mathematics", "Arts", "Language"];

  const fetchBooks = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiClient.getBooks({ page, search, category: category || undefined });
      setBooks(result.items.filter((b) => b.pdfUrl)); // Only books with PDFs
      setTotalPages(result.totalPages);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [page, search, category]);

  useEffect(() => { fetchBooks(); }, [fetchBooks]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">📚 ELibrary</h1>
          <p className="page-subtitle">Browse, read, and borrow academic PDF resources</p>
        </div>
        <Link to="/upload" className="btn btn-primary"><UploadIcon /> Upload PDF</Link>
      </div>

      <form className="search-bar" onSubmit={(e) => { e.preventDefault(); setPage(1); fetchBooks(); }}>
        <div className="search-input-wrapper"><SearchIcon /><input type="text" className="search-input" placeholder="Search by title, author…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <select className="filter-select" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
          <option value="">All Categories</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button type="submit" className="btn btn-primary">Search</button>
      </form>

      {loading ? (
        <div className="loading-content" style={{ padding: "4rem", textAlign: "center" }}><div className="loading-spinner" /></div>
      ) : books.length === 0 ? (
        <div className="empty-state"><h3>No PDFs found</h3><p>Be the first to upload!</p><Link to="/upload" className="btn btn-primary" style={{ marginTop: "1rem" }}>Upload a PDF</Link></div>
      ) : (
        <>
          <div className="library-grid">
            {books.map((book) => (
              <div key={book.id} className="library-card">
                <div className="library-card-cover">
                  <span className="library-card-emoji">📖</span>
                  {book.bookId && (
                    <span
                      className="library-book-id"
                      title="Copy Book ID"
                      onClick={(e) => handleCopy(e, book.bookId)}
                      style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "0.25rem", transition: "all 0.2s" }}
                    >
                      {book.bookId}
                      <span style={{ fontSize: "0.9em", opacity: 0.8 }}>
                        {copiedId === book.bookId ? "✓" : "📋"}
                      </span>
                    </span>
                  )}
                </div>
                <div className="library-card-body">
                  <h3 className="library-card-title">{book.title}</h3>
                  <p className="library-card-author">by {book.author}</p>
                  <span className="book-category">{book.category}</span>
                  {book.fileSize && <p className="library-card-size">{(book.fileSize / 1024 / 1024).toFixed(1)} MB · max {book.maxBorrowDays}d borrow</p>}
                </div>
                <div className="library-card-actions">
                  <button className="btn btn-primary btn-sm" onClick={() => navigate(`/library/${book.id}/read`)}>
                    <EyeIcon /> Read Online
                  </button>
                  {book.uploadedBy === user?.id && (
                    <button className="btn btn-secondary btn-sm" onClick={() => navigate(`/library/${book.id}/manage`)}>Manage</button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {totalPages > 1 && (
            <div className="pagination">
              <button className="pagination-btn" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => (
                <button key={i + 1} className={`pagination-btn ${page === i + 1 ? "active" : ""}`} onClick={() => setPage(i + 1)}>{i + 1}</button>
              ))}
              <button className="pagination-btn" disabled={page === totalPages} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ============================================================================
// Permissions Page (uploader manages download requests)
// ============================================================================
function PermissionsPage() {
  const [requests, setRequests] = useState<DownloadRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [responding, setResponding] = useState<string | null>(null);

  useEffect(() => {
    apiClient.getPendingDownloadRequests().then(setRequests).catch(console.error).finally(() => setLoading(false));
  }, []);

  const respond = async (requestId: string, approve: boolean) => {
    setResponding(requestId);
    try {
      await apiClient.respondDownload(requestId, approve);
      setRequests((prev) => prev.filter((r) => r.id !== requestId));
    } catch (e: any) { alert(e.message); }
    finally { setResponding(null); }
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Download Requests</h1>
        <p className="page-subtitle">Approve or reject download requests for your uploads</p>
      </div>
      {loading ? <div className="loading-content" style={{ padding: "4rem", textAlign: "center" }}><div className="loading-spinner" /></div>
        : requests.length === 0 ? (
          <div className="empty-state"><h3>No pending requests</h3><p>When students request download access, they'll appear here.</p></div>
        ) : (
          <div className="permissions-list">
            {requests.map((req) => (
              <div key={req.id} className="permission-card">
                <div className="permission-card-book">
                  <BookIcon />
                  <div>
                    <div className="permission-book-title">{req.book?.title || req.bookId}</div>
                    <div className="permission-book-id">{req.book?.bookId}</div>
                  </div>
                </div>
                <div className="permission-card-meta">
                  <span>Requester: <code>{req.requesterId}</code></span>
                  <span>{new Date(req.createdAt).toLocaleDateString()}</span>
                </div>
                <div className="permission-card-actions">
                  <button className="btn btn-success btn-sm" disabled={responding === req.id} onClick={() => respond(req.id, true)}>✓ Approve</button>
                  <button className="btn btn-danger btn-sm" disabled={responding === req.id} onClick={() => respond(req.id, false)}>✗ Reject</button>
                </div>
              </div>
            ))}
          </div>
        )}
    </div>
  );
}

// ============================================================================
// Dashboard Page (with active borrow countdowns)
// ============================================================================
function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [activeBorrows, setActiveBorrows] = useState<Borrow[]>([]);
  const [stats, setStats] = useState({ borrowed: 0, dueSoon: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [pendingRequests, setPendingRequests] = useState(0);
  const [returning, setReturning] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [active, all] = await Promise.all([
        apiClient.getMyActiveBorrows(),
        apiClient.getMyBorrows(),
      ]);
      setActiveBorrows(active);
      const threeDays = 3 * 86400000;
      const dueSoon = active.filter((b) => b.msRemaining != null && b.msRemaining <= threeDays);
      setStats({ borrowed: active.length, dueSoon: dueSoon.length, total: all.length });
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    load();
    // Check pending download requests for uploaders
    apiClient.getPendingDownloadRequests().then((reqs) => setPendingRequests(reqs.length)).catch(() => { });
  }, [load]);

  const handleReturn = async (borrowId: string) => {
    setReturning(borrowId);
    try {
      await apiClient.returnBook(borrowId);
      await load();
    } catch (e: any) { alert(e.message); }
    finally { setReturning(null); }
  };

  const getGreeting = () => {
    const h = new Date().getHours();
    return h < 12 ? "Good Morning" : h < 18 ? "Good Afternoon" : "Good Evening";
  };

  if (loading) return <div className="loading-content" style={{ padding: "4rem", textAlign: "center" }}><div className="loading-spinner" /></div>;

  return (
    <div className="dashboard">
      <div className="dashboard-header">
        <div className="dashboard-welcome">
          <h1 className="dashboard-greeting">{getGreeting()}, {user?.firstName}! 👋</h1>
          <p className="dashboard-subtitle">Track your borrowed PDFs and manage your reading challenges.</p>
        </div>
        <div className="dashboard-header-actions">
          {pendingRequests > 0 && (
            <button className="btn btn-warning" onClick={() => navigate("/permissions")}>
              🔔 {pendingRequests} Download Request{pendingRequests > 1 ? "s" : ""}
            </button>
          )}
          <Link to="/upload" className="btn btn-primary"><UploadIcon /> Upload PDF</Link>
        </div>
      </div>

      <div className="dashboard-stats">
        <div className="stat-card"><div className="stat-icon books"><BookIcon /></div><div className="stat-info"><span className="stat-value">{stats.borrowed}</span><span className="stat-label">Active Borrows</span></div></div>
        <div className="stat-card"><div className="stat-icon warning"><ClockIcon /></div><div className="stat-info"><span className="stat-value">{stats.dueSoon}</span><span className="stat-label">Due Soon</span></div></div>
        <div className="stat-card"><div className="stat-icon success"><TrendingUpIcon /></div><div className="stat-info"><span className="stat-value">{stats.total}</span><span className="stat-label">Total Borrows</span></div></div>
      </div>

      {/* Active Borrow Cards */}
      {activeBorrows.length > 0 && (
        <div className="dashboard-section">
          <h2 className="section-title">📚 Your Active Reading Challenges</h2>
          <div className="borrow-cards">
            {activeBorrows.map((borrow) => (
              <div key={borrow.id} className={`borrow-card ${borrow.msRemaining != null && borrow.msRemaining < 86400000 ? "urgent" : ""}`}>
                <div className="borrow-card-left">
                  <BorrowCountdown msRemaining={borrow.msRemaining ?? 0} durationDays={borrow.durationDays} />
                </div>
                <div className="borrow-card-info">
                  <h3 className="borrow-title">{borrow.book?.title || borrow.bookId}</h3>
                  <p className="borrow-author">{borrow.book?.author}</p>
                  {borrow.book?.bookId && <span className="book-id-badge">{borrow.book.bookId}</span>}
                  <p className="borrow-due">Due: {new Date(borrow.dueDate).toLocaleDateString()}</p>
                </div>
                <div className="borrow-card-actions">
                  {borrow.book?.pdfUrl && (
                    <button className="btn btn-primary btn-sm" onClick={() => navigate(`/library/${borrow.bookId}/read`)}>
                      <EyeIcon /> Read
                    </button>
                  )}
                  <button className="btn btn-secondary btn-sm" disabled={returning === borrow.id} onClick={() => handleReturn(borrow.id)}>
                    {returning === borrow.id ? <span className="loading-spinner" /> : "Return"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="dashboard-grid">
        <div className="dashboard-card">
          <div className="card-header"><h3>Quick Actions</h3></div>
          <div className="quick-actions">
            <button className="quick-action-btn" onClick={() => navigate("/library")}><BookIcon /><span>Browse Library</span></button>
            <button className="quick-action-btn" onClick={() => {
              navigate("/library");
              setTimeout(() => window.dispatchEvent(new CustomEvent('filter-my-uploads')), 100);
            }}><UploadIcon /><span>My Uploads</span></button>
            <button className="quick-action-btn" onClick={() => navigate("/upload")}><UploadIcon /><span>Upload PDF</span></button>
            <button className="quick-action-btn" onClick={() => navigate("/chat")}><ChatIcon /><span>Open Chat</span></button>
            {pendingRequests > 0 && (
              <button className="quick-action-btn" onClick={() => navigate("/permissions")}>
                <span style={{ fontSize: "1.2rem" }}>🔔</span><span>Download Requests</span>
              </button>
            )}
          </div>
        </div>
        {activeBorrows.length === 0 && (
          <div className="dashboard-card">
            <div className="card-header"><h3>Get Started</h3></div>
            <div style={{ padding: "1rem", color: "var(--text-secondary)" }}>
              <p>You have no active borrows. Browse the library and borrow a PDF to start a reading challenge!</p>
              <Link to="/library" className="btn btn-primary" style={{ marginTop: "1rem", display: "inline-flex" }}>Browse Library</Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// Books Page (legacy, for non-PDF books)
// ============================================================================
function BooksPage() {
  const navigate = useNavigate();
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const categories = ["Fiction", "Non-Fiction", "Science", "Technology", "History", "Biography", "Education"];

  const fetchBooks = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiClient.getBooks({ page, search, category: category || undefined });
      setBooks(result.items);
      setTotalPages(result.totalPages);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [page, search, category]);

  useEffect(() => { fetchBooks(); }, [fetchBooks]);

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Library Books</h1>
        <p className="page-subtitle">Browse and borrow books from our collection</p>
      </div>
      <form className="search-bar" onSubmit={(e) => { e.preventDefault(); setPage(1); fetchBooks(); }}>
        <div className="search-input-wrapper"><SearchIcon /><input type="text" className="search-input" placeholder="Search books by title or author…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <select className="filter-select" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
          <option value="">All Categories</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button type="submit" className="btn btn-primary">Search</button>
      </form>

      {loading ? <div className="loading-content" style={{ padding: "4rem", textAlign: "center" }}><div className="loading-spinner" /></div>
        : books.length === 0 ? <div className="empty-state"><h3>No books found</h3><p>Try adjusting your search or filters</p></div>
          : (
            <>
              <div className="book-grid">
                {books.map((book) => (
                  <div key={book.id} className="book-card" onClick={() => navigate(`/books/${book.id}`)}>
                    <div className="book-cover"><div className="book-cover-placeholder">📚</div></div>
                    <div className="book-info">
                      <h3 className="book-title">{book.title}</h3>
                      <p className="book-author">by {book.author}</p>
                      <div className="book-meta">
                        <span className="book-category">{book.category}</span>
                        <span className={`book-availability ${book.availableCopies > 0 ? "available" : "unavailable"}`}>
                          {book.availableCopies > 0 ? `${book.availableCopies} available` : "Unavailable"}
                        </span>
                      </div>
                      {book.bookId && <span className="book-id-badge" style={{ marginTop: "0.5rem" }}>{book.bookId}</span>}
                    </div>
                  </div>
                ))}
              </div>
              {totalPages > 1 && (
                <div className="pagination">
                  <button className="pagination-btn" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => (
                    <button key={i + 1} className={`pagination-btn ${page === i + 1 ? "active" : ""}`} onClick={() => setPage(i + 1)}>{i + 1}</button>
                  ))}
                  <button className="pagination-btn" disabled={page === totalPages} onClick={() => setPage(page + 1)}>Next</button>
                </div>
              )}
            </>
          )}
    </div>
  );
}

// ============================================================================
// Book Detail Page — with borrow duration selector
// ============================================================================
function BookDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [book, setBook] = useState<Book | null>(null);
  const [borrows, setBorrows] = useState<Borrow[]>([]);
  const [loading, setLoading] = useState(true);
  const [borrowing, setBorrowing] = useState(false);
  const [durationDays, setDurationDays] = useState(7);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [requestingDownload, setRequestingDownload] = useState(false);
  const [downloadRequested, setDownloadRequested] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      if (!id) return;
      try {
        const [bookData, borrowsData] = await Promise.all([apiClient.getBook(id), apiClient.getMyBorrows()]);
        setBook(bookData);
        setBorrows(borrowsData);
      } catch (e) { setError("Failed to load book details"); }
      finally { setLoading(false); }
    };
    fetchData();
  }, [id]);

  const activeBorrow = borrows.find((b) => b.bookId === id && b.status === "ACTIVE");

  const handleBorrow = async () => {
    if (!id || !book) return;
    setBorrowing(true); setError("");
    try {
      await apiClient.borrowBook(id, durationDays);
      setSuccess(`Book borrowed for ${durationDays} day${durationDays > 1 ? "s" : ""}!`);
      const [updatedBook, updatedBorrows] = await Promise.all([apiClient.getBook(id), apiClient.getMyBorrows()]);
      setBook(updatedBook); setBorrows(updatedBorrows);
    } catch (err: any) { setError(err.message || "Failed to borrow book"); }
    finally { setBorrowing(false); }
  };

  const handleReturn = async () => {
    if (!activeBorrow) return;
    setBorrowing(true); setError("");
    try {
      await apiClient.returnBook(activeBorrow.id);
      setSuccess("Book returned!");
      const [updatedBook, updatedBorrows] = await Promise.all([apiClient.getBook(id!), apiClient.getMyBorrows()]);
      setBook(updatedBook); setBorrows(updatedBorrows);
    } catch (err: any) { setError(err.message || "Failed to return book"); }
    finally { setBorrowing(false); }
  };

  const handleRequestDownload = async () => {
    if (!id) return;
    setRequestingDownload(true);
    try {
      await apiClient.requestDownload(id);
      setDownloadRequested(true);
      setSuccess("Download request sent to the uploader!");
    } catch (err: any) { setError(err.message); }
    finally { setRequestingDownload(false); }
  };

  if (loading) return <div className="loading-content" style={{ padding: "4rem", textAlign: "center" }}><div className="loading-spinner" /></div>;
  if (!book) return <div className="empty-state"><h3>Book not found</h3><button className="btn btn-primary" onClick={() => navigate("/books")}>Back to Books</button></div>;

  return (
    <div>
      <Link to="/books" className="back-link"><ArrowLeftIcon /> Back to Books</Link>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="book-detail">
        <div className="book-detail-cover">
          <div className="book-cover-placeholder" style={{ fontSize: "5rem" }}>📚</div>
          {book.bookId && <div style={{ marginTop: "1rem" }}><span className="book-id-badge">{book.bookId}</span></div>}
        </div>
        <div className="book-detail-info">
          <h1 className="book-detail-title">{book.title}</h1>
          <p className="book-detail-author">by {book.author}</p>

          <div className="book-detail-meta">
            <span className="book-category">{book.category}</span>
            <span className={`book-availability ${book.availableCopies > 0 ? "available" : "unavailable"}`}>{book.availableCopies} of {book.totalCopies} available</span>
          </div>

          {book.description && <div className="book-description"><h3>Description</h3><p>{book.description}</p></div>}

          {/* PDF Actions */}
          {book.pdfUrl && (
            <div className="pdf-actions">
              <button className="btn btn-primary" onClick={() => navigate(`/library/${book.id}/read`)}>
                <EyeIcon /> Read Online
              </button>
              {book.downloadAllowed ? (
                <a className="btn btn-success" href={book.pdfUrl} download target="_blank" rel="noreferrer">
                  <DownloadIcon /> Download PDF
                </a>
              ) : user?.id !== book.uploadedBy ? (
                <button className="btn btn-secondary" onClick={handleRequestDownload} disabled={requestingDownload || downloadRequested}>
                  {downloadRequested ? "✓ Request Sent" : requestingDownload ? <span className="loading-spinner" /> : <><LockIcon /> Request Download</>}
                </button>
              ) : (
                <button className="btn btn-secondary" onClick={() => apiClient.setDownloadPermission(book.id, !book.downloadAllowed).then((b) => setBook((prev) => prev ? { ...prev, downloadAllowed: b.downloadAllowed } : prev))}>
                  {book.downloadAllowed ? "Lock Download" : "Allow Download"}
                </button>
              )}
            </div>
          )}

          {/* Borrow Section */}
          <div className="book-actions">
            {activeBorrow ? (
              <>
                <div className="badge badge-success">
                  <ClockIcon /> Due: {new Date(activeBorrow.dueDate).toLocaleDateString()}
                </div>
                <button className="btn btn-secondary" onClick={handleReturn} disabled={borrowing}>
                  {borrowing ? <span className="loading-spinner" /> : "Return Book"}
                </button>
              </>
            ) : book.availableCopies > 0 ? (
              <div className="borrow-form">
                <label className="form-label">Borrow for: <strong>{durationDays} day{durationDays > 1 ? "s" : ""}</strong></label>
                <input type="range" min="1" max={book.maxBorrowDays || 21} value={durationDays} onChange={(e) => setDurationDays(Number(e.target.value))} className="form-range" />
                <div className="range-labels"><span>1 day</span><span>{book.maxBorrowDays || 21} days</span></div>
                <button className="btn btn-primary" onClick={handleBorrow} disabled={borrowing}>
                  {borrowing ? <span className="loading-spinner" /> : "Borrow Book"}
                </button>
              </div>
            ) : (
              <button className="btn btn-primary" disabled>Unavailable</button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Login Page
// ============================================================================
function LoginPage() {
  const { login, register, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [isRegister, setIsRegister] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({ email: "", password: "", firstName: "", lastName: "", role: "student" });

  useEffect(() => { if (isAuthenticated) navigate("/dashboard"); }, [isAuthenticated, navigate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault(); setError(""); setLoading(true);
    try {
      if (isRegister) await register(formData);
      else await login({ email: formData.email, password: formData.password });
      navigate("/dashboard");
    } catch (err: any) { setError(err.message || "An error occurred"); }
    finally { setLoading(false); }
  };

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div className="auth-header">
          <div className="auth-logo">📚</div>
          <h1 className="auth-title">{isRegister ? "Join EduLibrary" : "Welcome Back"}</h1>
          <p className="auth-subtitle">{isRegister ? "Create your account to access the ELibrary" : "Sign in to your account"}</p>
        </div>
        {error && <div className="alert alert-error">{error}</div>}
        <form onSubmit={handleSubmit}>
          {isRegister && (
            <>
              <div className="form-row">
                <div className="form-group"><label className="form-label">First Name</label><input type="text" className="form-input" required value={formData.firstName} onChange={(e) => setFormData({ ...formData, firstName: e.target.value })} placeholder="First name" /></div>
                <div className="form-group"><label className="form-label">Last Name</label><input type="text" className="form-input" required value={formData.lastName} onChange={(e) => setFormData({ ...formData, lastName: e.target.value })} placeholder="Last name" /></div>
              </div>
              <div className="form-group">
                <label className="form-label">Role</label>
                <select className="form-input" value={formData.role} onChange={(e) => setFormData({ ...formData, role: e.target.value })}>
                  <option value="student">Student</option>
                  <option value="teacher">Teacher</option>
                </select>
              </div>
            </>
          )}
          <div className="form-group"><label className="form-label">Email</label><input type="email" className="form-input" required value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} placeholder="Enter your email" /></div>
          <div className="form-group"><label className="form-label">Password</label><input type="password" className="form-input" required value={formData.password} onChange={(e) => setFormData({ ...formData, password: e.target.value })} placeholder="Enter your password" /></div>
          <button type="submit" className="btn btn-primary btn-lg" style={{ width: "100%" }} disabled={loading}>
            {loading ? <span className="loading-spinner" /> : isRegister ? "Create Account" : "Sign In"}
          </button>
        </form>
        <div className="auth-toggle">
          {isRegister ? "Already have an account?" : "Don't have an account?"}
          <button className="auth-toggle-link" onClick={() => setIsRegister(!isRegister)} style={{ background: "none", border: "none", cursor: "pointer" }}>
            {isRegister ? "Sign In" : "Sign Up"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Chat Page — with @mention support and WhatsApp-style DMs
// ============================================================================
function ChatPage() {
  const { user } = useAuth();
  const { emit, on, isConnected } = useSocket();
  const [systemRooms] = useState([
    { id: "general", name: "General Discussion" },
    { id: "help", name: "Help & Support" },
    { id: "teachers", name: "Teacher Lounge" },
  ]);
  const [users, setUsers] = useState<User[]>([]);
  const [activeRoom, setActiveRoom] = useState("general");
  const [currentServerRoom, setCurrentServerRoom] = useState("general");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [mentionSuggestions, setMentionSuggestions] = useState<Book[]>([]);
  const [showMentions, setShowMentions] = useState(false);
  const [mentionSearch, setMentionSearch] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);


  useEffect(() => {
    apiClient.getUsers().then(u => setUsers(u.filter(x => x.id !== user?.id))).catch(console.error);
  }, [user]);

  // Auto-focus input on mount and when room changes or connects
  useEffect(() => {
    if (isConnected) {
      const timer = setTimeout(() => inputRef.current?.focus(), 100);
      return () => clearTimeout(timer);
    }
  }, [activeRoom, isConnected]);

  const switchRoom = (id: string) => {
    if (id === activeRoom) return;
    emit("leave_room", currentServerRoom);
    setActiveRoom(id);
    setMessages([]);
  };

  const getSenderName = (senderId: string) => {
    if (senderId === user?.id) return "You";
    if (senderId === "sys_groq_bot") return "Groq AI";
    const u = users.find(x => x.id === senderId);
    return u ? `${u.firstName} ${u.lastName}` : "User";
  };

  useEffect(() => {
    if (!isConnected) return;
    const isSys = systemRooms.some(r => r.id === activeRoom);

    if (isSys) {
      setCurrentServerRoom(activeRoom);
      emit("join_room", { roomId: activeRoom });
      apiClient.getChatHistory(activeRoom).then(setMessages).catch(console.error);
    } else {
      emit("join_room", { participantId: activeRoom }, (res: any) => {
        if (res && res.success && res.roomId) {
          setCurrentServerRoom(res.roomId);
          apiClient.getChatHistory(res.roomId).then(setMessages).catch(console.error);
        }
      });
    }
  }, [activeRoom, isConnected, emit, systemRooms]);

  useEffect(() => {
    const unsubMsg = on("new_message", (data: any) => {
      const message: ChatMessage = {
        id: data._id || data.id,
        roomId: data.roomId,
        senderId: data.senderId,
        senderName: data.senderName || "",
        content: data.content,
        timestamp: data.createdAt || data.timestamp,
        read: !!data.readAt,
        bookMention: data.bookMention,
      };
      if (message.roomId === currentServerRoom) {
        setMessages((prev) => [...prev, message]);
      }
    });
    const unsubTyping = on("user_typing", (data: unknown) => {
      const td = data as { userId: string; userName: string; roomId: string };
      if (td.roomId === currentServerRoom && td.userId !== user?.id) {
        setTypingUsers((prev) => prev.includes(td.userName) ? prev : [...prev, td.userName]);
        setTimeout(() => setTypingUsers((prev) => prev.filter((u) => u !== td.userName)), 3000);
      }
    });
    return () => { unsubMsg(); unsubTyping(); };
  }, [on, currentServerRoom, user]);

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [messages]);

  // @mention autocomplete
  useEffect(() => {
    if (!mentionSearch) { setMentionSuggestions([]); return; }
    const t = setTimeout(() => {
      apiClient.getBooks({ search: mentionSearch, pageSize: 5 }).then((res) => setMentionSuggestions(res.items.filter((b) => b.bookId))).catch(() => { });
    }, 300);
    return () => clearTimeout(t);
  }, [mentionSearch]);

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setNewMessage(val);
    // Detect @mention trigger
    const atIdx = val.lastIndexOf("@");
    if (atIdx !== -1 && atIdx === val.length - 1 - (val.length - 1 - atIdx)) {
      const query = val.slice(atIdx + 1);
      if (!query.includes(" ") && query.length >= 0) {
        setMentionSearch(query);
        setShowMentions(true);
        return;
      }
    }
    setShowMentions(false);
    setMentionSearch("");
  };

  const insertMention = (book: Book) => {
    const atIdx = newMessage.lastIndexOf("@");
    const before = newMessage.slice(0, atIdx);
    setNewMessage(`${before}@${book.bookId} `);
    setShowMentions(false);
    setMentionSearch("");
    inputRef.current?.focus();
  };

  const handleSend = (e: FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !user) return;
    emit("send_message", { roomId: currentServerRoom, content: newMessage.trim(), messageType: "text" });
    setNewMessage("");
  };

  const activeName = systemRooms.find(r => r.id === activeRoom)?.name || users.find(u => u.id === activeRoom)?.firstName + " " + users.find(u => u.id === activeRoom)?.lastName;

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Chat</h1>
        <p className="page-subtitle">Connect with teachers and fellow students · type <code>@LIB-</code> to mention a book</p>
      </div>
      <div className="chat-container">
        <aside className="chat-sidebar">
          <div className="chat-sidebar-header"><h3 className="chat-sidebar-title">Rooms</h3></div>
          <div className="chat-room-list-wrapper">
            <div className="chat-room-list">
              {systemRooms.map((room) => (
                <div key={room.id} className={`chat-room-item ${activeRoom === room.id ? "active" : ""}`} onClick={() => switchRoom(room.id)}>
                  <div className="chat-room-name">{room.name}</div>
                </div>
              ))}
            </div>
            <div className="chat-sidebar-header" style={{ marginTop: '0.5rem' }}><h3 className="chat-sidebar-title">Direct Messages</h3></div>
            <div className="chat-room-list">
              {users.map((u) => (
                <div key={u.id} className={`chat-room-item ${activeRoom === u.id ? "active" : ""}`} onClick={() => switchRoom(u.id)}>
                  <div className="chat-room-name">{u.firstName} {u.lastName} <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginLeft: "4px" }}>({u.role})</span></div>
                </div>
              ))}
            </div>
          </div>
        </aside>
        <div className="chat-main">
          <div className="chat-header">
            <div className="chat-header-info">
              <h3>{activeName}</h3>
              <p>{isConnected ? "Connected" : "Connecting…"}</p>
            </div>
          </div>
          <div className="chat-messages">
            {messages.length === 0 ? (
              <div className="empty-state" style={{ padding: "2rem" }}>
                <p style={{ color: "var(--text-muted)" }}>No messages yet. Start the conversation! 💬</p>
                <p style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>Tip: type <code>@LIB-</code> to mention a book from the library.</p>
              </div>
            ) : messages.map((message) => (
              <div key={message.id} className={`message ${message.senderId === user?.id ? "sent" : "received"}`}>
                {message.senderId !== user?.id && <div className="message-sender">{getSenderName(message.senderId)}</div>}
                <div className="message-content">{message.content}</div>
                {message.bookMention && <BookMentionCard mention={message.bookMention} />}
                <div className="message-time">{new Date(message.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>
          {typingUsers.length > 0 && <div className="typing-indicator">{typingUsers.join(", ")} {typingUsers.length === 1 ? "is" : "are"} typing…</div>}
          <div className="chat-input-wrapper">
            {/* @mention dropdown */}
            {showMentions && mentionSuggestions.length > 0 && (
              <div className="mention-dropdown">
                {mentionSuggestions.map((book) => (
                  <div key={book.id} className="mention-option" onClick={() => insertMention(book)}>
                    <span className="mention-option-id">{book.bookId}</span>
                    <span className="mention-option-title">{book.title}</span>
                    <span className="mention-option-author">by {book.author}</span>
                  </div>
                ))}
              </div>
            )}
            <form className="chat-input-area" onSubmit={handleSend}>
              <input ref={inputRef} type="text" className="chat-input" placeholder="Type a message… (@LIB-XXXX to mention a book)" value={newMessage} onChange={handleInputChange} onKeyDown={() => emit("typing", { roomId: activeRoom })} disabled={!isConnected} />
              <button type="submit" className="btn btn-primary" disabled={!isConnected || !newMessage.trim()}><SendIcon /></button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Floating Chat Widget
// ============================================================================
function FloatingChat() {
  const navigate = useNavigate();
  const location = useLocation();
  const { on } = useSocket();
  const [unread, setUnread] = useState(0);

  // Count incoming messages as unread while not on /chat
  useEffect(() => {
    const unsub = on("new_message", () => {
      if (location.pathname !== "/chat") setUnread((n) => n + 1);
    });
    return unsub;
  }, [on, location.pathname]);

  // Hide the button on the /chat page itself
  if (location.pathname === "/chat") return null;

  return (
    <button
      className="chat-fab"
      onClick={() => { setUnread(0); navigate("/chat"); }}
      title="Open Chat"
      style={{ position: "fixed", bottom: "24px", right: "24px", zIndex: 1000 }}
    >
      <ChatIcon />
      {unread > 0 && <span className="chat-fab-badge">{unread}</span>}
    </button>
  );
}

// ============================================================================
// Layout
// ============================================================================
function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [showDropdown, setShowDropdown] = useState(false);
  const getInitials = (f: string, l: string) => `${f[0]}${l[0]}`.toUpperCase();

  return (
    <div className="app-layout">
      <nav className="navbar">
        <div className="navbar-content">
          <Link to="/dashboard" className="navbar-brand"><BookIcon />EduLibrary</Link>
          <div className="navbar-links">
            <Link to="/dashboard" className={`nav-link ${location.pathname === "/dashboard" ? "active" : ""}`}><DashboardIcon /> Dashboard</Link>
            <Link to="/library" className={`nav-link ${location.pathname.startsWith("/library") ? "active" : ""}`}><BookIcon /> Library</Link>
            <Link to="/books" className={`nav-link ${location.pathname.startsWith("/book") && !location.pathname.startsWith("/books/") ? "active" : location.pathname === "/books" ? "active" : ""}`}><BookIcon /> Books</Link>
            <Link to="/upload" className={`nav-link ${location.pathname === "/upload" ? "active" : ""}`}><UploadIcon /> Upload</Link>
            <Link to="/chat" className={`nav-link ${location.pathname === "/chat" ? "active" : ""}`}><ChatIcon /> Chat</Link>
            {user && (
              <div className="user-menu">
                <div className="user-menu-trigger" onClick={() => setShowDropdown(!showDropdown)}>
                  <div className="user-avatar">{getInitials(user.firstName, user.lastName)}</div>
                  <div className="user-info"><div className="user-name">{user.firstName} {user.lastName}</div><div className="user-role">{user.role}</div></div>
                </div>
                {showDropdown && (
                  <div className="user-dropdown">
                    <Link to="/permissions" className="user-dropdown-item" onClick={() => setShowDropdown(false)}>🔔 Download Requests</Link>
                    <button className="user-dropdown-item danger" onClick={() => { logout(); navigate("/login"); }}><LogoutIcon /> Logout</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </nav>
      <main className="main-content">{children}</main>
      <FloatingChat />
      <footer className="footer"><p>© 2024 EduLibrary. Built for students and teachers.</p></footer>
    </div>
  );
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <div className="loading-overlay"><div className="loading-content"><div className="loading-spinner" /><p>Loading…</p></div></div>;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

// ============================================================================
// App
// ============================================================================
function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <SocketProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/dashboard" element={<ProtectedRoute><Layout><DashboardPage /></Layout></ProtectedRoute>} />
            <Route path="/library" element={<ProtectedRoute><Layout><LibraryPage /></Layout></ProtectedRoute>} />
            <Route path="/library/:bookId/read" element={<ProtectedRoute><PDFReaderPage /></ProtectedRoute>} />
            <Route path="/upload" element={<ProtectedRoute><Layout><UploadPage /></Layout></ProtectedRoute>} />
            <Route path="/permissions" element={<ProtectedRoute><Layout><PermissionsPage /></Layout></ProtectedRoute>} />
            <Route path="/books" element={<ProtectedRoute><Layout><BooksPage /></Layout></ProtectedRoute>} />
            <Route path="/books/:id" element={<ProtectedRoute><Layout><BookDetailPage /></Layout></ProtectedRoute>} />
            <Route path="/chat" element={<ProtectedRoute><Layout><ChatPage /></Layout></ProtectedRoute>} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </SocketProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
