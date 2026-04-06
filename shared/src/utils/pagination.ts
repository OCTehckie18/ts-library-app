/**
 * Pagination utility functions
 * Demonstrates: Pagination concept
 */

import { PaginationParams, PaginatedResult } from "../types/index.js";

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 100;

export function parsePaginationParams(query: {
  page?: string | number;
  limit?: string | number;
  sortBy?: string;
  sortOrder?: string;
}): PaginationParams {
  const page = Math.max(1, parseInt(String(query.page || DEFAULT_PAGE), 10));
  const limit = Math.min(
    MAX_LIMIT,
    Math.max(1, parseInt(String(query.limit || DEFAULT_LIMIT), 10)),
  );
  const sortOrder = query.sortOrder === "desc" ? "desc" : "asc";

  return {
    page,
    limit,
    ...(query.sortBy ? { sortBy: query.sortBy } : {}),
    sortOrder,
  };
}

export function createPaginatedResult<T>(
  data: T[],
  total: number,
  params: PaginationParams,
): PaginatedResult<T> {
  const totalPages = Math.ceil(total / params.limit);

  return {
    data,
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages,
      hasNext: params.page < totalPages,
      hasPrev: params.page > 1,
    },
  };
}

export function getSkipCount(params: PaginationParams): number {
  return (params.page - 1) * params.limit;
}

/**
 * Cursor-based pagination for infinite scroll
 * More efficient for large datasets
 */
export interface CursorPaginationParams {
  cursor?: string;
  limit: number;
  direction: "forward" | "backward";
}

export interface CursorPaginatedResult<T> {
  data: T[];
  cursors: {
    next?: string;
    prev?: string;
  };
  hasMore: boolean;
}

export function encodeCursor(id: string, timestamp: Date): string {
  const payload = { id, ts: timestamp.toISOString() };
  return Buffer.from(JSON.stringify(payload)).toString("base64");
}

export function decodeCursor(cursor: string): { id: string; ts: Date } | null {
  try {
    const decoded = Buffer.from(cursor, "base64").toString("utf-8");
    const payload = JSON.parse(decoded) as { id: string; ts: string };
    return { id: payload.id, ts: new Date(payload.ts) };
  } catch {
    return null;
  }
}
