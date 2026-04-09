import mongoose, { Schema, Document } from "mongoose";

export enum DownloadRequestStatus {
  PENDING = "PENDING",
  APPROVED = "APPROVED",
  REJECTED = "REJECTED",
}

export interface IDownloadRequest extends Document {
  bookId: mongoose.Types.ObjectId;
  requesterId: string;    // userId of person requesting download
  uploaderId: string;     // userId of the book's uploader (denormalised for fast lookup)
  status: DownloadRequestStatus;
  respondedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const DownloadRequestSchema = new Schema<IDownloadRequest>(
  {
    bookId: { type: Schema.Types.ObjectId, ref: "Book", required: true },
    requesterId: { type: String, required: true },
    uploaderId: { type: String, required: true },
    status: {
      type: String,
      enum: Object.values(DownloadRequestStatus),
      default: DownloadRequestStatus.PENDING,
    },
    respondedAt: { type: Date },
  },
  { timestamps: true }
);

// A user can only have one pending/approved request per book
DownloadRequestSchema.index({ bookId: 1, requesterId: 1 }, { unique: true });

// Uploader lookup: find all requests for books they own
DownloadRequestSchema.index({ uploaderId: 1, status: 1 });

// Requester lookup: find all my download requests
DownloadRequestSchema.index({ requesterId: 1 });

export const DownloadRequest = mongoose.model<IDownloadRequest>(
  "DownloadRequest",
  DownloadRequestSchema
);
