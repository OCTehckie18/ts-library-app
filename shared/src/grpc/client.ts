/**
 * gRPC Auth Client
 * Client for connecting to the Auth gRPC server with circuit breaker
 */

import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import path from "path";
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
    callback: (
      error: grpc.ServiceError | null,
      response?: ValidateTokenResponse,
    ) => void,
  ) => void;
  getUser: (
    request: GetUserRequest,
    callback: (
      error: grpc.ServiceError | null,
      response?: UserResponse,
    ) => void,
  ) => void;
  checkPermission: (
    request: CheckPermissionRequest,
    callback: (
      error: grpc.ServiceError | null,
      response?: CheckPermissionResponse,
    ) => void,
  ) => void;
  getUsers: (
    request: GetUsersRequest,
    callback: (
      error: grpc.ServiceError | null,
      response?: GetUsersResponse,
    ) => void,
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
    protoPath?: string,
  ) {
    this.host = host;
    this.port = port;

    // Use provided proto path or construct default path
    // When running, proto is at shared/proto/auth.proto relative to shared/dist/grpc/
    this.protoPath =
      protoPath || path.join(process.cwd(), "shared", "proto", "auth.proto");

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
    const authPackage = protoDescriptor[
      AUTH_GRPC_CONFIG.packageName
    ] as unknown as {
      AuthService: new (
        address: string,
        credentials: grpc.ChannelCredentials,
        options?: grpc.ChannelOptions,
      ) => AuthServiceClient;
    };

    if (!authPackage || !authPackage.AuthService) {
      throw new Error(
        `Failed to load AuthService from proto at ${this.protoPath}`,
      );
    }

    const address = `${this.host}:${this.port}`;

    this.client = new authPackage.AuthService(
      address,
      grpc.credentials.createInsecure(),
      {
        "grpc.keepalive_time_ms": AUTH_GRPC_CONFIG.keepAliveTimeMs,
        "grpc.keepalive_timeout_ms": AUTH_GRPC_CONFIG.keepAliveTimeoutMs,
        "grpc.max_reconnect_backoff_ms": AUTH_GRPC_CONFIG.maxReconnectBackoffMs,
        "grpc.initial_reconnect_backoff_ms":
          AUTH_GRPC_CONFIG.initialReconnectBackoffMs,
      },
    );

    this.connected = true;
    console.log(`[GrpcAuthClient] Connected to ${address}`);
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
      callback: (error: grpc.ServiceError | null, response?: TResponse) => void,
    ) => void,
    request: TRequest,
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
    request: ValidateTokenRequest,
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
      request,
    );
  }

  /**
   * Check user permissions
   */
  async checkPermission(
    request: CheckPermissionRequest,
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
      request,
    );
  }
}
