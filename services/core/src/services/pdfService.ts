import path from "path";
import fs from "fs";

// Docker-volume upload directory — resolved relative to the service root
const UPLOAD_DIR = process.env.PDF_UPLOAD_DIR
  ? path.resolve(process.env.PDF_UPLOAD_DIR)
  : path.resolve(process.cwd(), "uploads");

// Ensure directory exists on startup
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

/**
 * Generate a unique BookID in the format LIB-XXXX (base36 last 4 chars of
 * a timestamp + random component to keep it short and collision-resistant).
 */
export function generateBookId(): string {
  const ts = Date.now().toString(36).toUpperCase().slice(-4);
  const rand = Math.floor(Math.random() * 36 * 36)
    .toString(36)
    .toUpperCase()
    .padStart(2, "0");
  return `LIB-${ts}${rand}`;
}

/**
 * Returns the publicly accessible URL path for a stored PDF.
 * The core service serves /uploads/* as static files.
 */
export function getPdfUrl(filename: string): string {
  const baseUrl =
    process.env.CORE_PUBLIC_URL ?? `http://localhost:${process.env.CORE_PORT ?? 3002}`;
  return `${baseUrl}/uploads/${filename}`;
}

/**
 * Deletes a PDF file from the upload directory by filename.
 */
export async function deletePdf(filename: string): Promise<void> {
  const target = path.join(UPLOAD_DIR, filename);
  if (fs.existsSync(target)) {
    await fs.promises.unlink(target);
  }
}

export { UPLOAD_DIR };
