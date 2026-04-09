import express, { Request, Response } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { Book } from "../models/Book.js";
import {
  generateBookId,
  getPdfUrl,
  UPLOAD_DIR,
} from "../services/pdfService.js";

const router = express.Router();

// ── Multer storage: Docker volume directory ───────────────────────────────────
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    if (!fs.existsSync(UPLOAD_DIR)) {
      fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    }
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    // Unique name: timestamp + random suffix + sanitised original name
    const ext = path.extname(file.originalname).toLowerCase();
    const safe = path
      .basename(file.originalname, ext)
      .replace(/[^a-z0-9]/gi, "_")
      .slice(0, 40);
    const uniqueName = `${Date.now()}-${Math.random().toString(36).slice(2)}-${safe}${ext}`;
    cb(null, uniqueName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === "application/pdf") {
      cb(null, true);
    } else {
      cb(new Error("Only PDF files are allowed"));
    }
  },
});

// ── POST /upload ──────────────────────────────────────────────────────────────
// Body (multipart/form-data):
//   file      — the PDF
//   bookId    — optional: if provided, attach PDF to existing book
//   title     — required if creating a new book
//   author    — required if creating a new book
//   category  — required if creating a new book
//   description, isbn, maxBorrowDays — optional
router.post(
  "/",
  upload.single("file"),
  async (req: Request, res: Response): Promise<any> => {
    try {
      const userId = req.headers["x-user-id"] as string | undefined;
      if (!userId) {
        return res
          .status(401)
          .json({ success: false, error: "Authentication required" });
      }

      if (!req.file) {
        return res
          .status(400)
          .json({ success: false, error: "PDF file is required" });
      }

      const pdfUrl = getPdfUrl(req.file.filename);
      const fileSizeBytes = req.file.size;

      // If bookId provided — update existing book with this PDF
      if (req.body.bookId) {
        const book = await Book.findOne({ bookId: req.body.bookId });
        if (!book) {
          return res
            .status(404)
            .json({ success: false, error: "Book not found" });
        }
        if (book.uploadedBy !== userId) {
          return res
            .status(403)
            .json({
              success: false,
              error: "Only the original uploader can update this PDF",
            });
        }
        book.pdfUrl = pdfUrl;
        book.fileSize = fileSizeBytes;
        book.uploadedAt = new Date();
        await book.save();
        return res.json({ success: true, data: { book, pdfUrl } });
      }

      // Otherwise — create a new Book + attach PDF
      const { title, author, category, description, isbn, maxBorrowDays } =
        req.body;
      if (!title || !author || !category) {
        return res.status(400).json({
          success: false,
          error: "title, author, and category are required",
        });
      }

      // Generate unique bookId
      let bookId = generateBookId();
      while (await Book.findOne({ bookId })) {
        bookId = generateBookId();
      }

      const maxDays = Math.min(
        parseInt(maxBorrowDays ?? "21", 10) || 21,
        21
      );

      const book = await Book.create({
        title,
        author,
        isbn: isbn ?? `ISBN-${Date.now()}`,
        category,
        description,
        totalCopies: 1,
        availableCopies: 1,
        uploadedBy: userId,
        bookId,
        pdfUrl,
        fileSize: fileSizeBytes,
        uploadedAt: new Date(),
        maxBorrowDays: maxDays,
        downloadAllowed: false,
      });

      return res.status(201).json({
        success: true,
        data: { book, bookId, pdfUrl },
      });
    } catch (error: any) {
      console.error("Upload error:", error);
      return res.status(500).json({
        success: false,
        error: error?.message ?? "Upload failed",
      });
    }
  }
);

// ── DELETE /upload/:bookId ────────────────────────────────────────────────────
// Remove PDF from a book (uploader only)
router.delete("/:bookId", async (req: Request, res: Response): Promise<any> => {
  try {
    const userId = req.headers["x-user-id"] as string | undefined;
    if (!userId)
      return res
        .status(401)
        .json({ success: false, error: "Authentication required" });

    const book = await Book.findOne({ bookId: req.params.bookId });
    if (!book)
      return res
        .status(404)
        .json({ success: false, error: "Book not found" });
    if (book.uploadedBy !== userId)
      return res
        .status(403)
        .json({ success: false, error: "Only the uploader can delete the PDF" });

    if (book.pdfUrl) {
      const { deletePdf } = await import("../services/pdfService.js");
      const filename = path.basename(book.pdfUrl);
      await deletePdf(filename);
    }

    book.pdfUrl = null;
    book.fileSize = null;
    book.pageCount = null;
    book.uploadedAt = null;
    await book.save();

    return res.json({ success: true });
  } catch (error: any) {
    return res
      .status(500)
      .json({ success: false, error: error?.message ?? "Failed to delete PDF" });
  }
});

export { router as uploadRouter };
