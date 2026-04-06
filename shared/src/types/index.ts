// User Types
export enum UserRole {
  STUDENT = "student",
  TEACHER = "teacher",
  ADMIN = "admin",
}

export interface IUser {
  _id: string;
  email: string;
  passwordHash?: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  avatar?: string;
  bio?: string;
  department?: string;
  oauthProvider?: "google" | "github";
  oauthId?: string;
  createdAt: Date;
  updatedAt: Date;
  isActive: boolean;
}

export interface IStudent extends IUser {
  role: UserRole.STUDENT;
  enrollmentNumber: string;
  grade: string;
  assignedTeachers: string[]; // Teacher IDs
  borrowedBooks: string[]; // Book IDs
}

export interface ITeacher extends IUser {
  role: UserRole.TEACHER;
  employeeId: string;
  subjects: string[];
  assignedStudents: string[]; // Student IDs
}

// Book Types
export enum BookStatus {
  AVAILABLE = "available",
  BORROWED = "borrowed",
  RESERVED = "reserved",
  MAINTENANCE = "maintenance",
}

export interface IBook {
  _id: string;
  isbn: string;
  title: string;
  author: string;
  description: string;
  category: string;
  tags: string[];
  totalCopies: number;
  availableCopies: number;
  coverImage?: string;
  publishedYear: number;
  publisher: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IBorrowRecord {
  _id: string;
  bookId: string;
  userId: string;
  borrowDate: Date;
  dueDate: Date;
  returnDate?: Date;
  status: "active" | "returned" | "overdue";
  idempotencyKey: string; // For idempotent borrow operations
}

// Chat Types
export interface IChatMessage {
  _id: string;
  senderId: string;
  receiverId: string;
  content: string;
  messageType: "text" | "book_recommendation" | "system";
  bookId?: string; // If messageType is book_recommendation
  createdAt: Date;
  readAt?: Date;
}

export interface IChatRoom {
  _id: string;
  participants: [string, string]; // [teacherId, studentId]
  lastMessage?: IChatMessage;
  createdAt: Date;
  updatedAt: Date;
}

// Webhook Types
export interface IWebhookEvent {
  id: string;
  type:
    | "book.due_reminder"
    | "book.overdue"
    | "book.returned"
    | "chat.new_message";
  payload: Record<string, unknown>;
  timestamp: Date;
  delivered: boolean;
  retryCount: number;
}

// API Response Types
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
    totalPages?: number;
  };
}

// Pagination Types
export interface PaginationParams {
  page: number;
  limit: number;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
}

export interface PaginatedResult<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

// Auth Types
export interface JWTPayload {
  userId: string;
  email: string;
  role: UserRole;
  iat: number;
  exp: number;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

// Idempotency
export interface IdempotencyRecord {
  key: string;
  response: unknown;
  statusCode: number;
  createdAt: Date;
  expiresAt: Date;
}
