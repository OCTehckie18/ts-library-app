import { Book } from "../models/Book.js";
import { BorrowRecord, BorrowStatus } from "../models/BorrowRecord.js";
import {
  DownloadRequest,
  DownloadRequestStatus,
} from "../models/DownloadRequest.js";
import mongoose from "mongoose";
import { cacheService } from "../services/cacheService.js";

export interface Context {
  userId?: string;
  userRole?: string;
}

const MAX_BORROW_DAYS = 21;

export const resolvers = {
  Query: {
    books: async (
      _: any,
      args: {
        page?: number;
        limit?: number;
        category?: string;
        search?: string;
      }
    ) => {
      const page = args.page || 1;
      const limit = args.limit || 10;
      const skip = (page - 1) * limit;

      const query: any = {};

      if (args.category) {
        query.category = args.category;
      }

      const isSearchQuery = !!args.search;
      if (args.search) {
        query.$text = { $search: args.search };
      }

      const cacheKey = `books:${page}:${limit}:${args.category || "all"}:${args.search || "none"}`;

      return cacheService.fetchWithPER(cacheKey, 300, async () => {
        const sortOption = isSearchQuery
          ? { score: { $meta: "textScore" as const } }
          : { _id: -1 as const };

        const findQuery = isSearchQuery
          ? Book.find(query, { score: { $meta: "textScore" } })
          : Book.find(query);

        const [items, total] = await Promise.all([
          findQuery.sort(sortOption).skip(skip).limit(limit),
          Book.countDocuments(query),
        ]);

        return {
          data: items,
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
            hasNext: page * limit < total,
            hasPrev: page > 1,
          },
        };
      });
    },

    book: async (_: any, { id }: { id: string }) => {
      return Book.findById(id);
    },

    bookByBookId: async (_: any, { bookId }: { bookId: string }) => {
      return Book.findOne({ bookId });
    },

    myBorrows: async (
      _: any,
      args: { page?: number; limit?: number },
      context: Context
    ) => {
      if (!context.userId) throw new Error("Unauthorized");

      const page = args.page || 1;
      const limit = Math.min(args.limit || 20, 100);
      const skip = (page - 1) * limit;

      const [items, total] = await Promise.all([
        BorrowRecord.find({ userId: context.userId })
          .populate("bookId")
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit),
        BorrowRecord.countDocuments({ userId: context.userId }),
      ]);

      return {
        data: items,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
          hasNext: page * limit < total,
          hasPrev: page > 1,
        },
      };
    },

    myActiveBorrows: async (_: any, __: any, context: Context) => {
      if (!context.userId) throw new Error("Unauthorized");

      const now = new Date();
      const records = await BorrowRecord.find({
        userId: context.userId,
        status: BorrowStatus.ACTIVE,
        dueDate: { $gte: now },
      })
        .populate("bookId")
        .sort({ dueDate: 1 });

      return records;
    },

    myDownloadRequests: async (_: any, __: any, context: Context) => {
      if (!context.userId) throw new Error("Unauthorized");
      return DownloadRequest.find({ requesterId: context.userId })
        .populate("bookId")
        .sort({ createdAt: -1 });
    },

    pendingDownloadRequests: async (_: any, __: any, context: Context) => {
      if (!context.userId) throw new Error("Unauthorized");
      return DownloadRequest.find({
        uploaderId: context.userId,
        status: DownloadRequestStatus.PENDING,
      })
        .populate("bookId")
        .sort({ createdAt: -1 });
    },
  },

  BorrowRecord: {
    book: async (parent: any) => {
      if (parent.bookId && typeof parent.bookId === "object") {
        return parent.bookId;
      }
      return Book.findById(parent.bookId);
    },
    msRemaining: (parent: any) => {
      if (
        parent.status !== BorrowStatus.ACTIVE ||
        parent.autoExpired
      )
        return null;
      const due = new Date(parent.dueDate).getTime();
      const now = Date.now();
      return Math.max(0, due - now);
    },
  },

  DownloadRequest: {
    book: async (parent: any) => {
      if (parent.bookId && typeof parent.bookId === "object") {
        return parent.bookId;
      }
      return Book.findById(parent.bookId);
    },
  },

  Mutation: {
    createBook: async (
      _: any,
      args: {
        title: string;
        author: string;
        category: string;
        description?: string;
        isbn?: string;
        maxBorrowDays?: number;
      },
      context: Context
    ) => {
      if (!context.userId) throw new Error("Unauthorized");

      // Generate a unique bookId
      const { generateBookId } = await import("../services/pdfService.js");
      let bookId = generateBookId();
      // Ensure uniqueness
      while (await Book.findOne({ bookId })) {
        bookId = generateBookId();
      }

      const maxBorrowDays = Math.min(
        args.maxBorrowDays ?? MAX_BORROW_DAYS,
        MAX_BORROW_DAYS
      );

      // Use timestamp as fallback ISBN
      const isbn = args.isbn ?? `ISBN-${Date.now()}`;

      const book = await Book.create({
        title: args.title,
        author: args.author,
        isbn,
        category: args.category,
        description: args.description,
        totalCopies: 1,
        availableCopies: 1,
        uploadedBy: context.userId,
        bookId,
        maxBorrowDays,
        downloadAllowed: false,
      });

      return book;
    },

    setDownloadPermission: async (
      _: any,
      { bookId, allowed }: { bookId: string; allowed: boolean },
      context: Context
    ) => {
      if (!context.userId) throw new Error("Unauthorized");
      const book = await Book.findById(bookId);
      if (!book) throw new Error("Book not found");
      if (book.uploadedBy !== context.userId)
        throw new Error("Only the uploader can change download permission");

      book.downloadAllowed = allowed;
      await book.save();
      return book;
    },

    borrowBook: async (
      _: any,
      { bookId, durationDays }: { bookId: string; durationDays: number },
      context: Context
    ) => {
      if (!context.userId) throw new Error("Unauthorized");

      // Clamp duration to 1–21
      const days = Math.max(1, Math.min(durationDays ?? 14, MAX_BORROW_DAYS));

      const session = await mongoose.startSession();
      session.startTransaction();

      try {
        const book = await Book.findById(bookId).session(session);
        if (!book) throw new Error("Book not found");
        if (book.availableCopies <= 0) throw new Error("No copies available");

        // Respect uploader's maxBorrowDays ceiling
        const effectiveDays = Math.min(days, book.maxBorrowDays);

        // Prevent double-borrowing the same book
        const existingActive = await BorrowRecord.findOne({
          userId: context.userId,
          bookId: book._id,
          status: BorrowStatus.ACTIVE,
        }).session(session);
        if (existingActive) throw new Error("You already have this book borrowed");

        book.availableCopies -= 1;
        await book.save({ session });

        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + effectiveDays);

        const [savedRecord] = await BorrowRecord.create(
          [
            {
              userId: context.userId,
              bookId: book._id,
              dueDate,
              durationDays: effectiveDays,
              status: BorrowStatus.ACTIVE,
            },
          ],
          { session }
        );

        await session.commitTransaction();
        return savedRecord;
      } catch (error) {
        await session.abortTransaction();
        throw error;
      } finally {
        await session.endSession();
      }
    },

    returnBook: async (
      _: any,
      { borrowId }: { borrowId: string },
      context: Context
    ) => {
      if (!context.userId) throw new Error("Unauthorized");

      const session = await mongoose.startSession();
      session.startTransaction();

      try {
        const record = await BorrowRecord.findOne({
          _id: borrowId,
          userId: context.userId,
          status: BorrowStatus.ACTIVE,
        }).session(session);

        if (!record) throw new Error("Active borrow record not found");

        record.status = BorrowStatus.RETURNED;
        record.returnDate = new Date();
        await record.save({ session });

        await Book.findByIdAndUpdate(
          record.bookId,
          { $inc: { availableCopies: 1 } },
          { session }
        );

        await session.commitTransaction();
        return record;
      } catch (error) {
        await session.abortTransaction();
        throw error;
      } finally {
        await session.endSession();
      }
    },

    requestDownload: async (
      _: any,
      { bookId }: { bookId: string },
      context: Context
    ) => {
      if (!context.userId) throw new Error("Unauthorized");

      const book = await Book.findById(bookId);
      if (!book) throw new Error("Book not found");
      if (!book.pdfUrl) throw new Error("This book has no PDF yet");
      if (book.downloadAllowed)
        throw new Error(
          "Download is already publicly allowed for this book"
        );

      // Upsert — if already exists, return it
      const existing = await DownloadRequest.findOne({
        bookId: book._id,
        requesterId: context.userId,
      });
      if (existing) return existing.populate("bookId");

      const req = await DownloadRequest.create({
        bookId: book._id,
        requesterId: context.userId,
        uploaderId: book.uploadedBy,
        status: DownloadRequestStatus.PENDING,
      });

      return req.populate("bookId");
    },

    respondDownload: async (
      _: any,
      { requestId, approve }: { requestId: string; approve: boolean },
      context: Context
    ) => {
      if (!context.userId) throw new Error("Unauthorized");

      const req = await DownloadRequest.findById(requestId).populate("bookId");
      if (!req) throw new Error("Download request not found");
      if (req.uploaderId !== context.userId)
        throw new Error("Only the uploader can respond");

      req.status = approve
        ? DownloadRequestStatus.APPROVED
        : DownloadRequestStatus.REJECTED;
      req.respondedAt = new Date();
      await req.save();

      return req;
    },
  },
};
