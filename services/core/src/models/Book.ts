import mongoose, { Schema, Document } from "mongoose";

export interface IBook extends Document {
  title: string;
  author: string;
  isbn: string;
  category: string;
  totalCopies: number;
  availableCopies: number;
  description: string;
  tags: string[];
  // ELibrary PDF fields
  bookId: string;            // e.g. "LIB-A4F2" — generated on upload
  pdfUrl: string | null;     // local disk path or null until uploaded
  uploadedBy: string;        // userId of the uploader
  downloadAllowed: boolean;  // creator can toggle
  fileSize: number | null;   // bytes
  pageCount: number | null;
  uploadedAt: Date | null;
  maxBorrowDays: number;     // uploader-set ceiling (default 21, absolute max 21)
  createdAt: Date;
  updatedAt: Date;
}

const BookSchema = new Schema<IBook>(
  {
    title: { type: String, required: true, trim: true },
    author: { type: String, required: true, trim: true },
    isbn: { type: String, required: true, unique: true },
    category: { type: String, required: true, index: true },
    totalCopies: { type: Number, required: true, min: 0, default: 1 },
    availableCopies: { type: Number, required: true, min: 0, default: 1 },
    description: { type: String },
    tags: [{ type: String, index: true }],
    // ELibrary additions
    bookId: { type: String, required: true, unique: true, index: true },
    pdfUrl: { type: String, default: null },
    uploadedBy: { type: String, required: true },
    downloadAllowed: { type: Boolean, default: false },
    fileSize: { type: Number, default: null },
    pageCount: { type: Number, default: null },
    uploadedAt: { type: Date, default: null },
    maxBorrowDays: { type: Number, default: 21, min: 1, max: 21 },
  },
  { timestamps: true }
);

// Query Optimization: Text index for search
BookSchema.index({ title: "text", author: "text", description: "text" });

// Query Optimization: Composite index for pagination and filtering
BookSchema.index({ category: 1, _id: -1 });
BookSchema.index({ availableCopies: 1, _id: -1 });

export const Book = mongoose.model<IBook>("Book", BookSchema);
