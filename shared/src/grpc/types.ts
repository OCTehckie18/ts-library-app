/**
 * gRPC Types for AuthService
 * TypeScript interfaces matching auth.proto definitions
 */

// ============================================================================
// Request/Response Types
// ============================================================================

export interface ValidateTokenRequest {
  token: string;
}

export interface ValidateTokenResponse {
  valid: boolean;
  user_id: string;
  email: string;
  role: string;
  expires_at: number;
  error: string;
}

export interface GetUserRequest {
  user_id: string;
}

export interface UserResponse {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: string;
  avatar: string;
  department: string;
  is_active: boolean;
  created_at: number;
}

export interface CheckPermissionRequest {
  user_id: string;
  resource: string;
  action: string;
}

export interface CheckPermissionResponse {
  allowed: boolean;
  reason: string;
}

export interface GetUsersRequest {
  user_ids: string[];
}

export interface GetUsersResponse {
  users: UserResponse[];
}

// ============================================================================
// Service Handler Interface
// ============================================================================

export interface IAuthServiceHandlers {
  validateToken(request: ValidateTokenRequest): Promise<ValidateTokenResponse>;
  getUser(request: GetUserRequest): Promise<UserResponse>;
  checkPermission(request: CheckPermissionRequest): Promise<CheckPermissionResponse>;
  getUsers(request: GetUsersRequest): Promise<GetUsersResponse>;
}

// ============================================================================
// gRPC Error Codes
// ============================================================================

export enum GrpcErrorCode {
  OK = 0,
  CANCELLED = 1,
  UNKNOWN = 2,
  INVALID_ARGUMENT = 3,
  DEADLINE_EXCEEDED = 4,
  NOT_FOUND = 5,
  ALREADY_EXISTS = 6,
  PERMISSION_DENIED = 7,
  RESOURCE_EXHAUSTED = 8,
  FAILED_PRECONDITION = 9,
  ABORTED = 10,
  OUT_OF_RANGE = 11,
  UNIMPLEMENTED = 12,
  INTERNAL = 13,
  UNAVAILABLE = 14,
  DATA_LOSS = 15,
  UNAUTHENTICATED = 16,
}

// ============================================================================
// Configuration Constants
// ============================================================================

export const AUTH_GRPC_CONFIG = {
  serviceName: "AuthService",
  packageName: "auth",
  protoPath: "../../proto/auth.proto",
  defaultHost: "localhost",
  defaultPort: 50051,
  keepAliveTimeMs: 10000,
  keepAliveTimeoutMs: 5000,
  maxReconnectBackoffMs: 10000,
  initialReconnectBackoffMs: 1000,
} as const;

// ============================================================================
// gRPC Callback Types (for internal use)
// ============================================================================

export type GrpcCallback<T> = (error: Error | null, response?: T) => void;

export interface GrpcServerCall<TRequest> {
  request: TRequest;
}

export type GrpcUnaryHandler<TRequest, TResponse> = (
  call: GrpcServerCall<TRequest>,
  callback: GrpcCallback<TResponse>
) => void;
