import mongoose, { Schema, Document } from "mongoose";

export enum BorrowStatus {
  ACTIVE = "ACTIVE",
  RETURNED = "RETURNED",
  OVERDUE = "OVERDUE",
}

export interface IBorrowRecord extends Document {
  userId: string; // The ID from auth service
  bookId: mongoose.Types.ObjectId;
  borrowDate: Date;
  dueDate: Date;
  returnDate?: Date;
  status: BorrowStatus;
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
      default: BorrowStatus.ACTIVE 
    },
  },
  { timestamps: true }
);

// Advanced Distributed Concepts: Sharding Key 
// In a real MongoDB Atlas sharded cluster, we would shard by hashed userId
// to distribute queries across worker nodes and partitions evenly
BorrowRecordSchema.index({ userId: "hashed" });

// Index for getting active borrows quickly
BorrowRecordSchema.index({ userId: 1, status: 1 });
BorrowRecordSchema.index({ bookId: 1, status: 1 });

export const BorrowRecord = mongoose.model<IBorrowRecord>("BorrowRecord", BorrowRecordSchema);
