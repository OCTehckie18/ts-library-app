/**
 * gRPC Auth Server
 * Wraps async handlers in gRPC unary callback style
 */

import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import path from "path";
import {
  IAuthServiceHandlers,
  AUTH_GRPC_CONFIG,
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

    // Use provided proto path or construct default path
    // When running, proto is at shared/proto/auth.proto relative to shared/dist/grpc/
    this.protoPath =
      protoPath || path.join(process.cwd(), "shared", "proto", "auth.proto");
  }

  /**
   * Wraps an async handler to gRPC unary callback style
   */
  private wrapAsyncHandler<TRequest, TResponse>(
    handler: (request: TRequest) => Promise<TResponse>,
  ): (
    call: GrpcServerCall<TRequest>,
    callback: GrpcCallback<TResponse>,
  ) => void {
    return (
      call: GrpcServerCall<TRequest>,
      callback: GrpcCallback<TResponse>,
    ) => {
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
    const authPackage = protoDescriptor[
      AUTH_GRPC_CONFIG.packageName
    ] as unknown as {
      AuthService: { service: grpc.ServiceDefinition };
    };

    if (!authPackage || !authPackage.AuthService) {
      throw new Error(
        `Failed to load AuthService from proto at ${this.protoPath}`,
      );
    }

    const serviceDefinition = authPackage.AuthService.service;

    // Create implementation with wrapped handlers
    const implementation: grpc.UntypedServiceImplementation = {
      validateToken: this.wrapAsyncHandler<
        ValidateTokenRequest,
        ValidateTokenResponse
      >(this.handlers.validateToken.bind(this.handlers)),
      getUser: this.wrapAsyncHandler<GetUserRequest, UserResponse>(
        this.handlers.getUser.bind(this.handlers),
      ),
      checkPermission: this.wrapAsyncHandler<
        CheckPermissionRequest,
        CheckPermissionResponse
      >(this.handlers.checkPermission.bind(this.handlers)),
      getUsers: this.wrapAsyncHandler<GetUsersRequest, GetUsersResponse>(
        this.handlers.getUsers.bind(this.handlers),
      ),
    };

    return { serviceDefinition, implementation };
  }

  /**
   * Start the gRPC server
   */
  async start(
    host: string = AUTH_GRPC_CONFIG.defaultHost,
    port: number = AUTH_GRPC_CONFIG.defaultPort,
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

    const address = `${host}:${port}`;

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
            `[GrpcAuthServer] Server started on ${host}:${boundPort}`,
          );
          resolve();
        },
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
