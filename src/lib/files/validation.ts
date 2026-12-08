import { createHash } from "node:crypto";
import {
  MAX_FILE_BYTES,
  type AttachmentFormat,
  type ValidatedUpload,
} from "./types";
import { readZipArchive } from "./archive";

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

const TEXT_EXTENSIONS: Record<string, { format: AttachmentFormat; contentType: string }> = {
  ".txt": { format: "text", contentType: "text/plain" },
  ".md": { format: "text", contentType: "text/markdown" },
  ".csv": { format: "csv", contentType: "text/csv" },
  ".json": { format: "text", contentType: "application/json" },
  ".xml": { format: "text", contentType: "application/xml" },
  ".yaml": { format: "text", contentType: "application/yaml" },
  ".yml": { format: "text", contentType: "application/yaml" },
};

const MIME_ALIASES: Record<string, string[]> = {
  "text/markdown": ["text/markdown", "text/plain"],
  "text/csv": ["text/csv", "text/plain", "application/vnd.ms-excel"],
  "application/yaml": ["application/yaml", "application/x-yaml", "text/yaml", "text/plain"],
  "application/xml": ["application/xml", "text/xml", "text/plain"],
  "application/rtf": ["application/rtf", "text/rtf"],
  "audio/mp4": ["audio/mp4", "audio/x-m4a", "audio/m4a"],
  "video/quicktime": ["video/quicktime"],
};

function safeFilename(value: string) {
  const normalized = value.normalize("NFC").trim();
  if (
    !normalized ||
    normalized.length > 255 ||
    normalized === "." ||
    normalized === ".." ||
    /[\\/\0-\x1f\x7f]/.test(normalized)
  ) {
    throw new Error("INVALID_FILENAME");
  }
  return normalized;
}

function hasSignature(bytes: Buffer, signature: number[]) {
  return signature.every((value, index) => bytes[index] === value);
}

function decodeUtf8(bytes: Buffer) {
  if (bytes.includes(0)) throw new Error("INVALID_TEXT_FILE");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    throw new Error("INVALID_TEXT_FILE");
  }
}

function assertMimeMatches(declared: string, detected: string) {
  if (!declared) return;
  const allowed = MIME_ALIASES[detected] ?? [detected];
  if (!allowed.includes(declared.toLowerCase())) {
    throw new Error("MIME_TYPE_MISMATCH");
  }
}

function inspectZip(bytes: Buffer, format: "docx" | "xlsx" | "pptx") {
  const entries = readZipArchive(bytes);
  const names = new Set(entries.keys());
  const required = {
    docx: ["[Content_Types].xml", "word/document.xml"],
    xlsx: ["[Content_Types].xml", "xl/workbook.xml"],
    pptx: ["[Content_Types].xml", "ppt/presentation.xml"],
  }[format];
  if (!required.every((name) => names.has(name))) {
    throw new Error("INVALID_OFFICE_DOCUMENT");
  }
  const contentType = {
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  }[format];
  return { entries, contentType };
}

export function validateUpload(
  filenameInput: string,
  declaredContentType: string,
  input: Uint8Array,
  maxFileBytes = MAX_FILE_BYTES,
): ValidatedUpload {
  const filename = safeFilename(filenameInput);
  const extension = filename.slice(filename.lastIndexOf(".")).toLowerCase();
  const bytes = Buffer.from(input);
  if (bytes.length === 0) throw new Error("EMPTY_FILE");
  if (bytes.length > maxFileBytes) throw new Error("FILE_TOO_LARGE");

  let format: AttachmentFormat;
  let contentType: string;
  if (extension in TEXT_EXTENSIONS) {
    decodeUtf8(bytes);
    ({ format, contentType } = TEXT_EXTENSIONS[extension]);
  } else if (extension === ".rtf") {
    if (!/^\s*\{\\rtf\d?/i.test(decodeUtf8(bytes))) throw new Error("INVALID_RTF");
    format = "rtf";
    contentType = "application/rtf";
  } else if (extension === ".pdf") {
    if (!bytes.subarray(0, 1_024).includes(Buffer.from("%PDF-"))) throw new Error("INVALID_PDF");
    format = "pdf";
    contentType = "application/pdf";
  } else if ([".jpg", ".jpeg", ".png", ".webp", ".gif"].includes(extension)) {
    const imageSignatures: Record<string, boolean> = {
      ".jpg": hasSignature(bytes, [0xff, 0xd8, 0xff]),
      ".jpeg": hasSignature(bytes, [0xff, 0xd8, 0xff]),
      ".png": hasSignature(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ".webp": hasSignature(bytes, [0x52, 0x49, 0x46, 0x46]) &&
        bytes.subarray(8, 12).toString("ascii") === "WEBP",
      ".gif": ["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString("ascii")),
    };
    if (!imageSignatures[extension]) throw new Error("INVALID_IMAGE");
    format = "image";
    contentType = extension === ".jpg" || extension === ".jpeg"
      ? "image/jpeg"
      : extension === ".png"
        ? "image/png"
        : extension === ".webp"
          ? "image/webp"
          : "image/gif";
    if (!IMAGE_TYPES.has(contentType)) throw new Error("UNSUPPORTED_IMAGE");
  } else if (extension === ".docx" || extension === ".xlsx" || extension === ".pptx") {
    if (!hasSignature(bytes, [0x50, 0x4b, 0x03, 0x04])) throw new Error("INVALID_OFFICE_DOCUMENT");
    format = extension.slice(1) as "docx" | "xlsx" | "pptx";
    const inspected = inspectZip(bytes, format);
    contentType = inspected.contentType;
  } else if (extension === ".wav") {
    if (
      bytes.subarray(0, 4).toString("ascii") !== "RIFF" ||
      bytes.subarray(8, 12).toString("ascii") !== "WAVE"
    ) throw new Error("INVALID_AUDIO");
    format = "audio";
    contentType = "audio/wav";
  } else if (extension === ".mp3") {
    if (!hasSignature(bytes, [0x49, 0x44, 0x33]) && !(bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) {
      throw new Error("INVALID_AUDIO");
    }
    format = "audio";
    contentType = "audio/mpeg";
  } else if (extension === ".m4a" || extension === ".mp4" || extension === ".mov") {
    const brand = bytes.subarray(8, 12).toString("ascii");
    if (bytes.subarray(4, 8).toString("ascii") !== "ftyp") throw new Error("INVALID_MEDIA");
    if (extension === ".m4a") {
      if (!["M4A ", "M4B ", "mp42", "isom"].includes(brand)) throw new Error("INVALID_MEDIA");
      format = "audio";
      contentType = "audio/mp4";
    } else if (extension === ".mov") {
      if (brand !== "qt  ") throw new Error("INVALID_MEDIA");
      format = "video";
      contentType = "video/quicktime";
    } else {
      if (!["isom", "iso2", "mp41", "mp42", "avc1", "M4V "].includes(brand)) {
        throw new Error("INVALID_MEDIA");
      }
      format = "video";
      contentType = "video/mp4";
    }
  } else {
    throw new Error("UNSUPPORTED_FILE_TYPE");
  }

  assertMimeMatches(declaredContentType, contentType);
  return {
    filename,
    contentType,
    format,
    bytes,
    byteSize: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}
