const fs = require('fs');
const path = require('path');

// Create client directories
const clientDirs = [
  'client/src/api',
  'client/src/context',
  'client/src/hooks',
  'client/src/pages',
  'client/src/components',
  'client/src/types',
];
clientDirs.forEach(dir => {
  const dirPath = path.join(__dirname, dir);
  fs.mkdirSync(dirPath, { recursive: true });
  console.log(`Created directory: ${dirPath}`);
});

const dirPath = path.join(__dirname, 'shared', 'src', 'grpc');

fs.mkdirSync(dirPath, { recursive: true });
console.log(`Directory created: ${dirPath}`);

// Create the types.ts file
const typesContent = `/**
 * TypeScript types matching the auth.proto definitions
 * Manually created to avoid dependency on proto generation tools
 */

// Request/Response types for ValidateToken RPC
export interface ValidateTokenRequest {
  token: string;
}

export interface ValidateTokenResponse {
  valid: boolean;
  userId: string;
  email: string;
  role: string;
  expiresAt: number;
  error: string;
}

// Request/Response types for GetUser RPC
export interface GetUserRequest {
  userId: string;
}

export interface UserResponse {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  avatar: string;
  department: string;
  isActive: boolean;
  createdAt: number;
}

// Request/Response types for CheckPermission RPC
export interface CheckPermissionRequest {
  userId: string;
  resource: string;
  action: string;
}

export interface CheckPermissionResponse {
  allowed: boolean;
  reason: string;
}

// Request/Response types for GetUsers RPC
export interface GetUsersRequest {
  userIds: string[];
}

export interface GetUsersResponse {
  users: UserResponse[];
}

// Service interface that auth service must implement
export interface IAuthService {
  validateToken(request: ValidateTokenRequest): Promise<ValidateTokenResponse>;
  getUser(request: GetUserRequest): Promise<UserResponse>;
  checkPermission(request: CheckPermissionRequest): Promise<CheckPermissionResponse>;
  getUsers(request: GetUsersRequest): Promise<GetUsersResponse>;
}

// gRPC call types for unary calls
export interface GrpcCallback<T> {
  (error: Error | null, response?: T): void;
}

// gRPC server call types
export interface GrpcServerUnaryCall<TRequest> {
  request: TRequest;
  metadata: Record<string, string[]>;
}

// gRPC client options
export interface GrpcClientOptions {
  host: string;
  port: number;
  secure?: boolean;
  timeout?: number;
}

// Default auth service gRPC configuration
export const AUTH_GRPC_CONFIG = {
  DEFAULT_HOST: 'localhost',
  DEFAULT_PORT: 50051,
  PROTO_PATH: '../proto/auth.proto',
  SERVICE_NAME: 'auth.AuthService',
  PACKAGE_NAME: 'auth',
} as const;
`;

fs.writeFileSync(path.join(dirPath, 'types.ts'), typesContent);
console.log('Created types.ts');

// Create the server.ts file
const serverContent = `/**
 * gRPC Server wrapper for the Auth Service
 * Provides base implementation that auth service can extend
 */

import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import * as path from 'path';
import {
  IAuthService,
  ValidateTokenRequest,
  ValidateTokenResponse,
  GetUserRequest,
  UserResponse,
  CheckPermissionRequest,
  CheckPermissionResponse,
  GetUsersRequest,
  GetUsersResponse,
  AUTH_GRPC_CONFIG,
  GrpcServerUnaryCall,
  GrpcCallback,
} from './types.js';

// Proto loader options for consistent behavior
const PROTO_LOADER_OPTIONS: protoLoader.Options = {
  keepCase: false, // Convert snake_case to camelCase
  longs: Number,
  enums: String,
  defaults: true,
  oneofs: true,
};

export interface GrpcAuthServerOptions {
  port?: number;
  host?: string;
}

/**
 * GrpcAuthServer - Base gRPC server for auth service
 * 
 * Usage:
 * \`\`\`typescript
 * const server = new GrpcAuthServer({
 *   validateToken: async (req) => { ... },
 *   getUser: async (req) => { ... },
 *   checkPermission: async (req) => { ... },
 *   getUsers: async (req) => { ... },
 * });
 * await server.start();
 * \`\`\`
 */
export class GrpcAuthServer {
  private server: grpc.Server;
  private port: number;
  private host: string;
  private isRunning = false;

  constructor(
    private readonly serviceImpl: IAuthService,
    options: GrpcAuthServerOptions = {},
  ) {
    this.port = options.port ?? AUTH_GRPC_CONFIG.DEFAULT_PORT;
    this.host = options.host ?? '0.0.0.0';
    this.server = new grpc.Server();
  }

  /**
   * Start the gRPC server
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      throw new Error('Server is already running');
    }

    // Load proto file
    const protoPath = path.resolve(__dirname, AUTH_GRPC_CONFIG.PROTO_PATH);
    const packageDefinition = protoLoader.loadSync(protoPath, PROTO_LOADER_OPTIONS);
    const proto = grpc.loadPackageDefinition(packageDefinition) as any;

    // Get the service definition
    const authService = proto[AUTH_GRPC_CONFIG.PACKAGE_NAME]?.AuthService;
    if (!authService) {
      throw new Error(\`Could not find AuthService in proto definition\`);
    }

    // Add service with wrapped handlers
    this.server.addService(authService.service, {
      validateToken: this.wrapHandler(this.serviceImpl.validateToken.bind(this.serviceImpl)),
      getUser: this.wrapHandler(this.serviceImpl.getUser.bind(this.serviceImpl)),
      checkPermission: this.wrapHandler(this.serviceImpl.checkPermission.bind(this.serviceImpl)),
      getUsers: this.wrapHandler(this.serviceImpl.getUsers.bind(this.serviceImpl)),
    });

    // Bind and start
    return new Promise((resolve, reject) => {
      const address = \`\${this.host}:\${this.port}\`;
      this.server.bindAsync(
        address,
        grpc.ServerCredentials.createInsecure(),
        (error, boundPort) => {
          if (error) {
            reject(error);
            return;
          }
          this.isRunning = true;
          console.info(\`[GrpcAuthServer] Started on \${this.host}:\${boundPort}\`);
          resolve();
        },
      );
    });
  }

  /**
   * Stop the gRPC server gracefully
   */
  async stop(): Promise<void> {
    if (!this.isRunning) {
      return;
    }

    return new Promise((resolve) => {
      this.server.tryShutdown(() => {
        this.isRunning = false;
        console.info('[GrpcAuthServer] Stopped');
        resolve();
      });
    });
  }

  /**
   * Force stop the server immediately
   */
  forceStop(): void {
    this.server.forceShutdown();
    this.isRunning = false;
    console.info('[GrpcAuthServer] Force stopped');
  }

  /**
   * Check if server is running
   */
  getIsRunning(): boolean {
    return this.isRunning;
  }

  /**
   * Get the server address
   */
  getAddress(): string {
    return \`\${this.host}:\${this.port}\`;
  }

  /**
   * Wrap async handler to gRPC callback style
   */
  private wrapHandler<TRequest, TResponse>(
    handler: (request: TRequest) => Promise<TResponse>,
  ): (call: GrpcServerUnaryCall<TRequest>, callback: GrpcCallback<TResponse>) => void {
    return async (call, callback) => {
      try {
        const response = await handler(call.request);
        callback(null, response);
      } catch (error) {
        console.error('[GrpcAuthServer] Handler error:', error);
        const grpcError = this.toGrpcError(error);
        callback(grpcError);
      }
    };
  }

  /**
   * Convert error to gRPC error
   */
  private toGrpcError(error: unknown): Error {
    if (error instanceof Error) {
      const grpcError = new Error(error.message) as any;
      grpcError.code = grpc.status.INTERNAL;
      
      // Map common error types to gRPC status codes
      if (error.message.includes('not found') || error.message.includes('Not found')) {
        grpcError.code = grpc.status.NOT_FOUND;
      } else if (error.message.includes('unauthorized') || error.message.includes('Unauthorized')) {
        grpcError.code = grpc.status.UNAUTHENTICATED;
      } else if (error.message.includes('forbidden') || error.message.includes('Forbidden')) {
        grpcError.code = grpc.status.PERMISSION_DENIED;
      } else if (error.message.includes('invalid') || error.message.includes('Invalid')) {
        grpcError.code = grpc.status.INVALID_ARGUMENT;
      }
      
      return grpcError;
    }
    
    const grpcError = new Error('Internal server error') as any;
    grpcError.code = grpc.status.INTERNAL;
    return grpcError;
  }
}

export { grpc, protoLoader };
`;

fs.writeFileSync(path.join(dirPath, 'server.ts'), serverContent);
console.log('Created server.ts');

// Create the client.ts file
const clientContent = `/**
 * gRPC Client for calling the Auth Service
 * Includes circuit breaker pattern for fault tolerance
 */

import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import * as path from 'path';
import {
  ValidateTokenRequest,
  ValidateTokenResponse,
  GetUserRequest,
  UserResponse,
  CheckPermissionRequest,
  CheckPermissionResponse,
  GetUsersRequest,
  GetUsersResponse,
  GrpcClientOptions,
  AUTH_GRPC_CONFIG,
} from './types.js';
import {
  CircuitBreaker,
  CircuitBreakerOptions,
  CircuitState,
} from '../utils/circuitBreaker.js';

// Proto loader options
const PROTO_LOADER_OPTIONS: protoLoader.Options = {
  keepCase: false,
  longs: Number,
  enums: String,
  defaults: true,
  oneofs: true,
};

// Default circuit breaker settings for gRPC client
const DEFAULT_CIRCUIT_BREAKER_OPTIONS: CircuitBreakerOptions = {
  failureThreshold: 5,
  successThreshold: 2,
  timeout: 30000, // 30 seconds before attempting recovery
};

export interface GrpcAuthClientConfig {
  host?: string;
  port?: number;
  timeout?: number; // Request timeout in ms
  circuitBreaker?: Partial<CircuitBreakerOptions>;
}

/**
 * GrpcAuthClient - Client for calling auth service via gRPC
 * 
 * Features:
 * - Circuit breaker for fault tolerance
 * - Automatic reconnection
 * - Configurable timeouts
 * 
 * Usage:
 * \`\`\`typescript
 * const client = new GrpcAuthClient({ host: 'auth-service', port: 50051 });
 * await client.connect();
 * const result = await client.validateToken({ token: 'xyz' });
 * \`\`\`
 */
export class GrpcAuthClient {
  private client: any;
  private circuitBreaker: CircuitBreaker;
  private isConnected = false;
  private config: Required<Omit<GrpcAuthClientConfig, 'circuitBreaker'>> & { circuitBreaker: CircuitBreakerOptions };

  constructor(config: GrpcAuthClientConfig = {}) {
    this.config = {
      host: config.host ?? AUTH_GRPC_CONFIG.DEFAULT_HOST,
      port: config.port ?? AUTH_GRPC_CONFIG.DEFAULT_PORT,
      timeout: config.timeout ?? 5000,
      circuitBreaker: {
        ...DEFAULT_CIRCUIT_BREAKER_OPTIONS,
        ...config.circuitBreaker,
      },
    };

    this.circuitBreaker = new CircuitBreaker(
      \`grpc-auth-client:\${this.config.host}:\${this.config.port}\`,
      this.config.circuitBreaker,
    );
  }

  /**
   * Connect to the auth service
   */
  async connect(): Promise<void> {
    if (this.isConnected) {
      return;
    }

    const protoPath = path.resolve(__dirname, AUTH_GRPC_CONFIG.PROTO_PATH);
    const packageDefinition = protoLoader.loadSync(protoPath, PROTO_LOADER_OPTIONS);
    const proto = grpc.loadPackageDefinition(packageDefinition) as any;

    const AuthService = proto[AUTH_GRPC_CONFIG.PACKAGE_NAME]?.AuthService;
    if (!AuthService) {
      throw new Error('Could not find AuthService in proto definition');
    }

    const address = \`\${this.config.host}:\${this.config.port}\`;
    this.client = new AuthService(
      address,
      grpc.credentials.createInsecure(),
      {
        'grpc.keepalive_time_ms': 10000,
        'grpc.keepalive_timeout_ms': 5000,
        'grpc.keepalive_permit_without_calls': 1,
      },
    );

    // Wait for connection to be ready
    return new Promise((resolve, reject) => {
      const deadline = Date.now() + this.config.timeout;
      this.client.waitForReady(deadline, (error: Error | undefined) => {
        if (error) {
          reject(new Error(\`Failed to connect to auth service at \${address}: \${error.message}\`));
          return;
        }
        this.isConnected = true;
        console.info(\`[GrpcAuthClient] Connected to \${address}\`);
        resolve();
      });
    });
  }

  /**
   * Disconnect from the auth service
   */
  disconnect(): void {
    if (this.client) {
      this.client.close();
      this.isConnected = false;
      console.info('[GrpcAuthClient] Disconnected');
    }
  }

  /**
   * Validate a JWT token
   */
  async validateToken(request: ValidateTokenRequest): Promise<ValidateTokenResponse> {
    return this.executeWithCircuitBreaker<ValidateTokenResponse>('validateToken', request);
  }

  /**
   * Get user by ID
   */
  async getUser(request: GetUserRequest): Promise<UserResponse> {
    return this.executeWithCircuitBreaker<UserResponse>('getUser', request);
  }

  /**
   * Check if user has permission
   */
  async checkPermission(request: CheckPermissionRequest): Promise<CheckPermissionResponse> {
    return this.executeWithCircuitBreaker<CheckPermissionResponse>('checkPermission', request);
  }

  /**
   * Get multiple users by IDs
   */
  async getUsers(request: GetUsersRequest): Promise<GetUsersResponse> {
    return this.executeWithCircuitBreaker<GetUsersResponse>('getUsers', request);
  }

  /**
   * Get circuit breaker state
   */
  getCircuitState(): CircuitState {
    return this.circuitBreaker.getState();
  }

  /**
   * Get circuit breaker statistics
   */
  getCircuitStats() {
    return this.circuitBreaker.getStats();
  }

  /**
   * Check if client is connected
   */
  getIsConnected(): boolean {
    return this.isConnected;
  }

  /**
   * Get the server address
   */
  getAddress(): string {
    return \`\${this.config.host}:\${this.config.port}\`;
  }

  /**
   * Execute a gRPC call with circuit breaker protection
   */
  private async executeWithCircuitBreaker<TResponse>(
    method: string,
    request: unknown,
  ): Promise<TResponse> {
    return this.circuitBreaker.execute(async () => {
      await this.ensureConnected();
      return this.callMethod<TResponse>(method, request);
    });
  }

  /**
   * Ensure client is connected, attempt reconnection if needed
   */
  private async ensureConnected(): Promise<void> {
    if (!this.isConnected) {
      await this.connect();
    }
  }

  /**
   * Call a gRPC method
   */
  private callMethod<TResponse>(method: string, request: unknown): Promise<TResponse> {
    return new Promise((resolve, reject) => {
      const deadline = new Date(Date.now() + this.config.timeout);
      
      this.client[method](
        request,
        { deadline },
        (error: grpc.ServiceError | null, response: TResponse) => {
          if (error) {
            // Mark as disconnected on certain errors
            if (this.isConnectionError(error)) {
              this.isConnected = false;
            }
            reject(this.toClientError(error));
            return;
          }
          resolve(response);
        },
      );
    });
  }

  /**
   * Check if error indicates connection issues
   */
  private isConnectionError(error: grpc.ServiceError): boolean {
    return [
      grpc.status.UNAVAILABLE,
      grpc.status.DEADLINE_EXCEEDED,
      grpc.status.UNKNOWN,
    ].includes(error.code);
  }

  /**
   * Convert gRPC error to client error
   */
  private toClientError(error: grpc.ServiceError): GrpcClientError {
    return new GrpcClientError(
      error.message,
      error.code,
      error.details,
    );
  }
}

/**
 * Custom error class for gRPC client errors
 */
export class GrpcClientError extends Error {
  constructor(
    message: string,
    public readonly code: grpc.status,
    public readonly details?: string,
  ) {
    super(message);
    this.name = 'GrpcClientError';
  }

  /**
   * Check if error is a "not found" error
   */
  isNotFound(): boolean {
    return this.code === grpc.status.NOT_FOUND;
  }

  /**
   * Check if error is an authentication error
   */
  isUnauthenticated(): boolean {
    return this.code === grpc.status.UNAUTHENTICATED;
  }

  /**
   * Check if error is a permission error
   */
  isPermissionDenied(): boolean {
    return this.code === grpc.status.PERMISSION_DENIED;
  }

  /**
   * Check if error is a connection/availability error
   */
  isUnavailable(): boolean {
    return this.code === grpc.status.UNAVAILABLE;
  }

  /**
   * Check if error is a timeout
   */
  isTimeout(): boolean {
    return this.code === grpc.status.DEADLINE_EXCEEDED;
  }
}

/**
 * Factory function to create a configured auth client
 */
export function createAuthClient(config?: GrpcAuthClientConfig): GrpcAuthClient {
  return new GrpcAuthClient(config);
}
`;

fs.writeFileSync(path.join(dirPath, 'client.ts'), clientContent);
console.log('Created client.ts');

// Create the index.ts file
const indexContent = `/**
 * gRPC module exports
 * Provides types, server, and client for auth service gRPC communication
 */

// Types
export * from './types.js';

// Server
export { GrpcAuthServer, type GrpcAuthServerOptions } from './server.js';

// Client
export {
  GrpcAuthClient,
  GrpcClientError,
  createAuthClient,
  type GrpcAuthClientConfig,
} from './client.js';

// Re-export grpc for convenience
export { grpc, protoLoader } from './server.js';
`;

fs.writeFileSync(path.join(dirPath, 'index.ts'), indexContent);
console.log('Created index.ts');

console.log('\\nAll gRPC files created successfully!');
