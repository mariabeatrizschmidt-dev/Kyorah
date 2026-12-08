export const MAX_FILE_BYTES = 1_000_000;
export const MAX_FILES_PER_MESSAGE = 5;
export const MAX_TOTAL_FILE_BYTES = 4_000_000;
export const MAX_EXTRACTED_TEXT_CHARS = 30_000;
export const MAX_TOTAL_CONTEXT_CHARS = 80_000;
export const MAX_ARCHIVE_ENTRIES = 500;
export const MAX_ARCHIVE_ENTRY_BYTES = 5_000_000;
export const MAX_ARCHIVE_TOTAL_BYTES = 15_000_000;
export const MAX_IMAGE_PIXELS = 40_000_000;
export const MAX_DOCUMENT_PAGES = 200;
export const MAX_SPREADSHEET_ROWS = 2_000;
export const MAX_SPREADSHEET_COLUMNS = 100;

export type AttachmentFormat =
  | "image"
  | "pdf"
  | "docx"
  | "text"
  | "rtf"
  | "csv"
  | "xlsx"
  | "pptx"
  | "audio"
  | "video";

export type ProcessingStatus = "complete" | "partial" | "prepared";

export type ValidatedUpload = {
  filename: string;
  contentType: string;
  format: AttachmentFormat;
  bytes: Buffer;
  byteSize: number;
  sha256: string;
};

export type ProcessedUpload = ValidatedUpload & {
  extractedText: string;
  processingStatus: ProcessingStatus;
  processingMetadata: Record<string, string | number | boolean | null | string[]>;
};

export type StoredAttachment = {
  id: string;
  messageId: string | null;
  filename: string;
  contentType: string;
  byteSize: number;
  createdAt: string;
  source: "chat" | "wimi";
  processingStatus: ProcessingStatus | "legacy";
  processingMetadata: Record<string, unknown>;
};
