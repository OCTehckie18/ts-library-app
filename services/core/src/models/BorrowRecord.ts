import mongoose, { Schema, Document } from "mongoose";

export enum BorrowStatus {
  ACTIVE = "ACTIVE",
  RETURNED = "RETURNED",
  OVERDUE = "OVERDUE",
  EXPIRED = "EXPIRED",   // auto-expired when dueDate passes without return
}

export interface IBorrowRecord extends Document {
  userId: string;
  bookId: mongoose.Types.ObjectId;
  borrowDate: Date;
  dueDate: Date;
  returnDate?: Date;
  status: BorrowStatus;
  durationDays: number;   // how many days the student chose (1–21)
  autoExpired: boolean;   // true if system expired it (not returned, just removed from dashboard)
  createdAt: Date;
  updatedAt: Date;
}

const BorrowRecordSchema = new Schema<IBorrowRecord>(
  {
    userId: { type: String, required: true },
    bookId: { type: Schema.Types.ObjectId, ref: "Book", required: true },
    borrowDate: { type: Date, default: Date.now },
    dueDate: { type: Date, required: true },
    returnDate: { type: Date },
    status: {
      type: String,
      enum: Object.values(BorrowStatus),
      default: BorrowStatus.ACTIVE,
    },
    durationDays: { type: Number, required: true, min: 1, max: 21, default: 14 },
    autoExpired: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// Advanced Distributed Concepts: Sharding Key
BorrowRecordSchema.index({ userId: "hashed" });

// Index for getting active borrows quickly
BorrowRecordSchema.index({ userId: 1, status: 1 });
BorrowRecordSchema.index({ bookId: 1, status: 1 });

// Index for expiry cron job — finds all ACTIVE records past their dueDate
BorrowRecordSchema.index({ status: 1, dueDate: 1 });

export const BorrowRecord = mongoose.model<IBorrowRecord>(
  "BorrowRecord",
  BorrowRecordSchema
);
