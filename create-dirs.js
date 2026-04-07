// This file creates necessary directories and gRPC files
const fs = require('fs');
const path = require('path');

const grpcDir = path.join(__dirname, 'shared', 'src', 'grpc');
fs.mkdirSync(grpcDir, { recursive: true });
console.log(`Created directory: ${grpcDir}`);

// ============================================================================
// types.ts
// ============================================================================
const typesContent = `/**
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
`;

fs.writeFileSync(path.join(grpcDir, 'types.ts'), typesContent);
console.log('Created types.ts');

// ============================================================================
// server.ts
// ============================================================================
const serverContent = `/**
 * gRPC Auth Server
 * Wraps async handlers in gRPC unary callback style
 */

import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import * as path from "path";
import { fileURLToPath } from "url";
import {
  IAuthServiceHandlers,
  AUTH_GRPC_CONFIG,
  GrpcErrorCode,
  ValidateTokenRequest,
  ValidateTokenResponse,
  GetUserRequest,
  UserResponse,
  CheckPermissionRequest,
  CheckPermissionResponse,
  GetUsersRequest,
  GetUsersResponse,
  GrpcCallback,
  GrpcServerCall,
} from "./types.js";

// ============================================================================
// Error Mapping
// ============================================================================

interface AppError extends Error {
  code?: string;
  statusCode?: number;
}

function mapErrorToGrpcStatus(error: AppError): grpc.StatusObject {
  const errorCode = error.code || "";
  const statusCode = error.statusCode;

  // Map common error codes to gRPC status
  if (errorCode === "NOT_FOUND" || statusCode === 404) {
    return {
      code: grpc.status.NOT_FOUND,
      details: error.message,
      metadata: new grpc.Metadata(),
    };
  }

  if (errorCode === "UNAUTHORIZED" || statusCode === 401) {
    return {
      code: grpc.status.UNAUTHENTICATED,
      details: error.message,
      metadata: new grpc.Metadata(),
    };
  }

  if (errorCode === "FORBIDDEN" || statusCode === 403) {
    return {
      code: grpc.status.PERMISSION_DENIED,
      details: error.message,
      metadata: new grpc.Metadata(),
    };
  }

  if (errorCode === "INVALID_ARGUMENT" || statusCode === 400) {
    return {
      code: grpc.status.INVALID_ARGUMENT,
      details: error.message,
      metadata: new grpc.Metadata(),
    };
  }

  if (errorCode === "ALREADY_EXISTS" || statusCode === 409) {
    return {
      code: grpc.status.ALREADY_EXISTS,
      details: error.message,
      metadata: new grpc.Metadata(),
    };
  }

  // Default to internal error
  return {
    code: grpc.status.INTERNAL,
    details: error.message || "Internal server error",
    metadata: new grpc.Metadata(),
  };
}

// ============================================================================
// GrpcAuthServer Class
// ============================================================================

export class GrpcAuthServer {
  private server: grpc.Server | null = null;
  private handlers: IAuthServiceHandlers;
  private protoPath: string;
  private isRunning: boolean = false;

  constructor(handlers: IAuthServiceHandlers, protoPath?: string) {
    this.handlers = handlers;

    // Resolve proto path relative to this file
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    this.protoPath =
      protoPath || path.resolve(__dirname, AUTH_GRPC_CONFIG.protoPath);
  }

  /**
   * Wraps an async handler to gRPC unary callback style
   */
  private wrapAsyncHandler<TRequest, TResponse>(
    handler: (request: TRequest) => Promise<TResponse>
  ): (call: GrpcServerCall<TRequest>, callback: GrpcCallback<TResponse>) => void {
    return (call: GrpcServerCall<TRequest>, callback: GrpcCallback<TResponse>) => {
      handler(call.request)
        .then((response) => {
          callback(null, response);
        })
        .catch((error: AppError) => {
          const grpcError = mapErrorToGrpcStatus(error);
          callback({
            code: grpcError.code,
            message: grpcError.details,
            name: "GrpcError",
            metadata: grpcError.metadata,
          } as unknown as Error);
        });
    };
  }

  /**
   * Load proto definition and create service implementation
   */
  private loadProtoAndGetService(): {
    serviceDefinition: grpc.ServiceDefinition;
    implementation: grpc.UntypedServiceImplementation;
  } {
    const packageDefinition = protoLoader.loadSync(this.protoPath, {
      keepCase: false,
      longs: Number,
      enums: String,
      defaults: true,
      oneofs: true,
    });

    const protoDescriptor = grpc.loadPackageDefinition(packageDefinition);
    const authPackage = protoDescriptor[AUTH_GRPC_CONFIG.packageName] as {
      AuthService: { service: grpc.ServiceDefinition };
    };

    if (!authPackage || !authPackage.AuthService) {
      throw new Error(
        \`Failed to load AuthService from proto at \${this.protoPath}\`
      );
    }

    const serviceDefinition = authPackage.AuthService.service;

    // Create implementation with wrapped handlers
    const implementation: grpc.UntypedServiceImplementation = {
      validateToken: this.wrapAsyncHandler<ValidateTokenRequest, ValidateTokenResponse>(
        this.handlers.validateToken.bind(this.handlers)
      ),
      getUser: this.wrapAsyncHandler<GetUserRequest, UserResponse>(
        this.handlers.getUser.bind(this.handlers)
      ),
      checkPermission: this.wrapAsyncHandler<CheckPermissionRequest, CheckPermissionResponse>(
        this.handlers.checkPermission.bind(this.handlers)
      ),
      getUsers: this.wrapAsyncHandler<GetUsersRequest, GetUsersResponse>(
        this.handlers.getUsers.bind(this.handlers)
      ),
    };

    return { serviceDefinition, implementation };
  }

  /**
   * Start the gRPC server
   */
  async start(
    host: string = AUTH_GRPC_CONFIG.defaultHost,
    port: number = AUTH_GRPC_CONFIG.defaultPort
  ): Promise<void> {
    if (this.isRunning) {
      throw new Error("Server is already running");
    }

    const { serviceDefinition, implementation } = this.loadProtoAndGetService();

    this.server = new grpc.Server({
      "grpc.keepalive_time_ms": AUTH_GRPC_CONFIG.keepAliveTimeMs,
      "grpc.keepalive_timeout_ms": AUTH_GRPC_CONFIG.keepAliveTimeoutMs,
    });

    this.server.addService(serviceDefinition, implementation);

    const address = \`\${host}:\${port}\`;

    return new Promise((resolve, reject) => {
      this.server!.bindAsync(
        address,
        grpc.ServerCredentials.createInsecure(),
        (error, boundPort) => {
          if (error) {
            reject(error);
            return;
          }

          this.isRunning = true;
          console.log(
            \`[GrpcAuthServer] Server started on \${host}:\${boundPort}\`
          );
          resolve();
        }
      );
    });
  }

  /**
   * Stop the gRPC server
   */
  async stop(): Promise<void> {
    if (!this.server || !this.isRunning) {
      return;
    }

    return new Promise((resolve) => {
      this.server!.tryShutdown(() => {
        this.isRunning = false;
        this.server = null;
        console.log("[GrpcAuthServer] Server stopped");
        resolve();
      });
    });
  }

  /**
   * Force stop the server (use for emergency shutdown)
   */
  forceStop(): void {
    if (this.server) {
      this.server.forceShutdown();
      this.isRunning = false;
      this.server = null;
      console.log("[GrpcAuthServer] Server force stopped");
    }
  }

  /**
   * Check if server is running
   */
  getIsRunning(): boolean {
    return this.isRunning;
  }
}
`;

fs.writeFileSync(path.join(grpcDir, 'server.ts'), serverContent);
console.log('Created server.ts');

// ============================================================================
// client.ts
// ============================================================================
const clientContent = `/**
 * gRPC Auth Client
 * Client for connecting to the Auth gRPC server with circuit breaker
 */

import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import * as path from "path";
import { fileURLToPath } from "url";
import {
  AUTH_GRPC_CONFIG,
  ValidateTokenRequest,
  ValidateTokenResponse,
  GetUserRequest,
  UserResponse,
  CheckPermissionRequest,
  CheckPermissionResponse,
  GetUsersRequest,
  GetUsersResponse,
} from "./types.js";

// ============================================================================
// Circuit Breaker
// ============================================================================

enum CircuitState {
  CLOSED = "CLOSED",
  OPEN = "OPEN",
  HALF_OPEN = "HALF_OPEN",
}

interface CircuitBreakerConfig {
  failureThreshold: number;
  resetTimeoutMs: number;
  halfOpenMaxCalls: number;
}

class CircuitBreaker {
  private state: CircuitState = CircuitState.CLOSED;
  private failureCount: number = 0;
  private lastFailureTime: number = 0;
  private halfOpenCalls: number = 0;
  private config: CircuitBreakerConfig;

  constructor(config: Partial<CircuitBreakerConfig> = {}) {
    this.config = {
      failureThreshold: config.failureThreshold ?? 5,
      resetTimeoutMs: config.resetTimeoutMs ?? 30000,
      halfOpenMaxCalls: config.halfOpenMaxCalls ?? 1,
    };
  }

  canExecute(): boolean {
    if (this.state === CircuitState.CLOSED) {
      return true;
    }

    if (this.state === CircuitState.OPEN) {
      const now = Date.now();
      if (now - this.lastFailureTime >= this.config.resetTimeoutMs) {
        this.state = CircuitState.HALF_OPEN;
        this.halfOpenCalls = 0;
        return true;
      }
      return false;
    }

    // HALF_OPEN state
    return this.halfOpenCalls < this.config.halfOpenMaxCalls;
  }

  recordSuccess(): void {
    if (this.state === CircuitState.HALF_OPEN) {
      this.state = CircuitState.CLOSED;
      this.failureCount = 0;
    }
  }

  recordFailure(): void {
    this.failureCount++;
    this.lastFailureTime = Date.now();

    if (this.state === CircuitState.HALF_OPEN) {
      this.state = CircuitState.OPEN;
      return;
    }

    if (this.failureCount >= this.config.failureThreshold) {
      this.state = CircuitState.OPEN;
    }
  }

  getState(): CircuitState {
    return this.state;
  }

  reset(): void {
    this.state = CircuitState.CLOSED;
    this.failureCount = 0;
    this.halfOpenCalls = 0;
  }
}

// ============================================================================
// GrpcAuthClient Class
// ============================================================================

type AuthServiceClient = grpc.Client & {
  validateToken: (
    request: ValidateTokenRequest,
    callback: (error: grpc.ServiceError | null, response?: ValidateTokenResponse) => void
  ) => void;
  getUser: (
    request: GetUserRequest,
    callback: (error: grpc.ServiceError | null, response?: UserResponse) => void
  ) => void;
  checkPermission: (
    request: CheckPermissionRequest,
    callback: (error: grpc.ServiceError | null, response?: CheckPermissionResponse) => void
  ) => void;
  getUsers: (
    request: GetUsersRequest,
    callback: (error: grpc.ServiceError | null, response?: GetUsersResponse) => void
  ) => void;
};

export class GrpcAuthClient {
  private client: AuthServiceClient | null = null;
  private circuitBreaker: CircuitBreaker;
  private protoPath: string;
  private host: string;
  private port: number;
  private connected: boolean = false;

  constructor(
    host: string = AUTH_GRPC_CONFIG.defaultHost,
    port: number = AUTH_GRPC_CONFIG.defaultPort,
    protoPath?: string
  ) {
    this.host = host;
    this.port = port;

    // Resolve proto path relative to this file
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    this.protoPath =
      protoPath || path.resolve(__dirname, AUTH_GRPC_CONFIG.protoPath);

    this.circuitBreaker = new CircuitBreaker({
      failureThreshold: 5,
      resetTimeoutMs: 30000,
    });
  }

  /**
   * Connect to the gRPC server
   */
  connect(): void {
    if (this.connected && this.client) {
      return;
    }

    const packageDefinition = protoLoader.loadSync(this.protoPath, {
      keepCase: false,
      longs: Number,
      enums: String,
      defaults: true,
      oneofs: true,
    });

    const protoDescriptor = grpc.loadPackageDefinition(packageDefinition);
    const authPackage = protoDescriptor[AUTH_GRPC_CONFIG.packageName] as {
      AuthService: new (
        address: string,
        credentials: grpc.ChannelCredentials,
        options?: grpc.ChannelOptions
      ) => AuthServiceClient;
    };

    if (!authPackage || !authPackage.AuthService) {
      throw new Error(
        \`Failed to load AuthService from proto at \${this.protoPath}\`
      );
    }

    const address = \`\${this.host}:\${this.port}\`;

    this.client = new authPackage.AuthService(
      address,
      grpc.credentials.createInsecure(),
      {
        "grpc.keepalive_time_ms": AUTH_GRPC_CONFIG.keepAliveTimeMs,
        "grpc.keepalive_timeout_ms": AUTH_GRPC_CONFIG.keepAliveTimeoutMs,
        "grpc.max_reconnect_backoff_ms": AUTH_GRPC_CONFIG.maxReconnectBackoffMs,
        "grpc.initial_reconnect_backoff_ms":
          AUTH_GRPC_CONFIG.initialReconnectBackoffMs,
      }
    );

    this.connected = true;
    console.log(\`[GrpcAuthClient] Connected to \${address}\`);
  }

  /**
   * Disconnect from the gRPC server
   */
  disconnect(): void {
    if (this.client) {
      this.client.close();
      this.client = null;
      this.connected = false;
      console.log("[GrpcAuthClient] Disconnected");
    }
  }

  /**
   * Check if connected
   */
  isConnected(): boolean {
    return this.connected && this.client !== null;
  }

  /**
   * Get circuit breaker state
   */
  getCircuitState(): string {
    return this.circuitBreaker.getState();
  }

  /**
   * Reset circuit breaker
   */
  resetCircuitBreaker(): void {
    this.circuitBreaker.reset();
  }

  /**
   * Promisify a gRPC client method with circuit breaker
   */
  private promisifyWithCircuitBreaker<TRequest, TResponse>(
    method: (
      request: TRequest,
      callback: (error: grpc.ServiceError | null, response?: TResponse) => void
    ) => void,
    request: TRequest
  ): Promise<TResponse> {
    return new Promise((resolve, reject) => {
      if (!this.circuitBreaker.canExecute()) {
        reject(new Error("Circuit breaker is open - service unavailable"));
        return;
      }

      if (!this.client) {
        reject(new Error("Client not connected"));
        return;
      }

      method.call(this.client, request, (error, response) => {
        if (error) {
          this.circuitBreaker.recordFailure();
          reject(error);
          return;
        }

        this.circuitBreaker.recordSuccess();
        resolve(response as TResponse);
      });
    });
  }

  /**
   * Validate a JWT token
   */
  async validateToken(
    request: ValidateTokenRequest
  ): Promise<ValidateTokenResponse> {
    if (!this.client) {
      throw new Error("Client not connected. Call connect() first.");
    }

    return this.promisifyWithCircuitBreaker<
      ValidateTokenRequest,
      ValidateTokenResponse
    >(this.client.validateToken, request);
  }

  /**
   * Get user by ID
   */
  async getUser(request: GetUserRequest): Promise<UserResponse> {
    if (!this.client) {
      throw new Error("Client not connected. Call connect() first.");
    }

    return this.promisifyWithCircuitBreaker<GetUserRequest, UserResponse>(
      this.client.getUser,
      request
    );
  }

  /**
   * Check user permissions
   */
  async checkPermission(
    request: CheckPermissionRequest
  ): Promise<CheckPermissionResponse> {
    if (!this.client) {
      throw new Error("Client not connected. Call connect() first.");
    }

    return this.promisifyWithCircuitBreaker<
      CheckPermissionRequest,
      CheckPermissionResponse
    >(this.client.checkPermission, request);
  }

  /**
   * Get multiple users by IDs
   */
  async getUsers(request: GetUsersRequest): Promise<GetUsersResponse> {
    if (!this.client) {
      throw new Error("Client not connected. Call connect() first.");
    }

    return this.promisifyWithCircuitBreaker<GetUsersRequest, GetUsersResponse>(
      this.client.getUsers,
      request
    );
  }
}
`;

fs.writeFileSync(path.join(grpcDir, 'client.ts'), clientContent);
console.log('Created client.ts');

// ============================================================================
// index.ts
// ============================================================================
const indexContent = `/**
 * gRPC Module Exports
 * Re-exports all gRPC types, server, and client
 */

export * from "./types.js";
export * from "./server.js";
export * from "./client.js";
`;

fs.writeFileSync(path.join(grpcDir, 'index.ts'), indexContent);
console.log('Created index.ts');

// Update shared/src/index.ts to uncomment gRPC export
const sharedIndexPath = path.join(__dirname, 'shared', 'src', 'index.ts');
let sharedIndex = fs.readFileSync(sharedIndexPath, 'utf8');
sharedIndex = sharedIndex.replace(
  '// gRPC - Run `node create-dirs.js` from project root to generate these files\n// export * from "./grpc/index.js";',
  '// gRPC\nexport * from "./grpc/index.js";'
);
fs.writeFileSync(sharedIndexPath, sharedIndex);
console.log('Updated shared/src/index.ts to export gRPC module');

console.log('\\nAll gRPC files created successfully!');
console.log('Run `npm run build` in the shared package to compile.');
