
import sharp, { type Metadata } from "sharp";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { posix } from "node:path";
import { readZipArchive } from "./archive";
import {
  MAX_DOCUMENT_PAGES,
  MAX_EXTRACTED_TEXT_CHARS,
  MAX_IMAGE_PIXELS,
  MAX_SPREADSHEET_COLUMNS,
  MAX_SPREADSHEET_ROWS,
  type ProcessedUpload,
  type ValidatedUpload,
} from "./types";

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: false,
});

function boundedText(value: string) {
  const truncated = value.length > MAX_EXTRACTED_TEXT_CHARS;
  return {
    text: truncated
      ? `${value.slice(0, MAX_EXTRACTED_TEXT_CHARS)}\n[Conteúdo reduzido pelo limite de extração.]`
      : value,
    truncated,
  };
}

function arrayValue<T>(value: T | T[] | null | undefined): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function attributes(value: unknown) {
  return value && typeof value === "object"
    ? value as Record<string, unknown>
    : {};
}

function getAttribute(value: unknown, name: string) {
  const object = attributes(value);
  for (const [key, field] of Object.entries(object)) {
    if (key.startsWith("@") && key.replace(/^@_?/, "").split(":").at(-1) === name) {
      return typeof field === "string" ? field : undefined;
    }
  }
  return undefined;
}

function parseXml(bytes: Uint8Array) {
  const xml = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (xml.length > 5_000_000 || /<!DOCTYPE|<!ENTITY/i.test(xml)) {
    throw new Error("INVALID_OFFICE_XML");
  }
  if (XMLValidator.validate(xml) !== true) throw new Error("INVALID_OFFICE_XML");
  return xmlParser.parse(xml) as Record<string, unknown>;
}

function collectElements(value: unknown, name: string, result: unknown[] = []) {
  if (Array.isArray(value)) {
    for (const child of value) collectElements(child, name, result);
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (key === name) {
        if (Array.isArray(child)) result.push(...child);
        else result.push(child);
      }
      else if (!key.startsWith("@")) collectElements(child, name, result);
    }
  }
  return result;
}

function collectText(value: unknown, name: string, result: string[] = []) {
  if (Array.isArray(value)) {
    for (const child of value) collectText(child, name, result);
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (key === name) {
        if (typeof child === "string") result.push(child);
        else if (child && typeof child === "object" && "#text" in child) {
          const text = (child as { "#text"?: unknown })["#text"];
          if (typeof text === "string") result.push(text);
        }
      } else if (!key.startsWith("@")) {
        collectText(child, name, result);
      }
    }
  }
  return result;
}

function paragraphs(value: unknown) {
  return collectElements(value, "p")
    .map((paragraph) => collectText(paragraph, "t").join(""))
    .filter((paragraph) => paragraph.length > 0);
}

function textFromXmlFile(entries: Map<string, Uint8Array>, name: string) {
  const bytes = entries.get(name);
  if (!bytes) throw new Error("OFFICE_CONTENT_MISSING");
  return parseXml(bytes);
}

function extractDocx(bytes: Uint8Array): {
  text: string;
  status: "complete" | "partial";
  metadata: ProcessedUpload["processingMetadata"];
} {
  const entries = readZipArchive(bytes);
  const document = textFromXmlFile(entries, "word/document.xml");
  const content = paragraphs(document).join("\n");
  if (!content.trim()) {
    return {
      text: "",
      status: "partial" as const,
      metadata: { structure: "paragraphs-and-tables", textAvailable: false },
    };
  }
  const bounded = boundedText(content);
  return {
    text: bounded.text,
    status: bounded.truncated ? "partial" as const : "complete" as const,
    metadata: {
      structure: "paragraphs-and-tables",
      pagination: "not-calculated",
      truncated: bounded.truncated,
    },
  };
}

function relationshipMap(value: unknown) {
  const relationships = collectElements(value, "Relationship");
  return new Map(
    relationships.flatMap((relationship) => {
      const id = getAttribute(relationship, "Id");
      const target = getAttribute(relationship, "Target");
      return id && target ? [[id, target] as const] : [];
    }),
  );
}

function officePath(base: string, target: string) {
  const normalized = target.startsWith("/")
    ? posix.normalize(target.slice(1))
    : posix.normalize(posix.join(base, target));
  if (normalized.startsWith("../") || normalized.startsWith("/")) {
    throw new Error("INVALID_OFFICE_RELATIONSHIP");
  }
  return normalized;
}

function parseSharedStrings(entries: Map<string, Uint8Array>) {
  const bytes = entries.get("xl/sharedStrings.xml");
  if (!bytes) return [];
  const document = parseXml(bytes);
  return collectElements(document, "si").map((item) => collectText(item, "t").join(""));
}

function cellValue(cell: unknown, sharedStrings: string[]) {
  const record = attributes(cell);
  if ("f" in record) return "[Fórmula não executada]";
  const type = getAttribute(cell, "t");
  const value = typeof record.v === "string"
    ? record.v
    : record.v && typeof record.v === "object" && "#text" in record.v
      ? String((record.v as { "#text": unknown })["#text"])
      : "";
  if (type === "s") {
    const shared = Number(value);
    return Number.isInteger(shared) ? sharedStrings[shared] ?? "" : "";
  }
  if (type === "inlineStr") return collectText(record.is, "t").join("");
  if (type === "b") return value === "1" ? "TRUE" : "FALSE";
  if (type === "e") return "[valor de erro]";
  return value;
}

function extractXlsx(bytes: Uint8Array) {
  const entries = readZipArchive(bytes);
  const workbook = textFromXmlFile(entries, "xl/workbook.xml");
  const relationships = textFromXmlFile(entries, "xl/_rels/workbook.xml.rels");
  const sheets = collectElements(workbook, "sheet");
  const relationIds = relationshipMap(relationships);
  const sharedStrings = parseSharedStrings(entries);
  const output: string[] = [];
  const sheetNames: string[] = [];
  let totalRows = 0;
  let truncated = false;

  for (const sheet of sheets.slice(0, 100)) {
    const name = getAttribute(sheet, "name") || `Planilha ${sheetNames.length + 1}`;
    const relationId = getAttribute(sheet, "id");
    const target = relationId ? relationIds.get(relationId) : undefined;
    if (!target) throw new Error("INVALID_OFFICE_RELATIONSHIP");
    const path = officePath("xl", target);
    const sheetXml = textFromXmlFile(entries, path);
    const sheetData = collectElements(sheetXml, "sheetData")[0];
    const rows = arrayValue(attributes(sheetData).row);
    sheetNames.push(name);
    output.push(`[Planilha: ${name}]`);
    for (const row of rows) {
      if (totalRows >= MAX_SPREADSHEET_ROWS) {
        truncated = true;
        break;
      }
      const cells = arrayValue(attributes(row).c).slice(0, MAX_SPREADSHEET_COLUMNS);
      if (arrayValue(attributes(row).c).length > MAX_SPREADSHEET_COLUMNS) truncated = true;
      const values = cells.map((cell) => cellValue(cell, sharedStrings));
      output.push(values.join(" | "));
      totalRows += 1;
    }
    if (totalRows >= MAX_SPREADSHEET_ROWS) break;
  }
  if (sheets.length > 100) truncated = true;
  const bounded = boundedText(output.join("\n"));
  truncated ||= bounded.truncated;
  return {
    text: bounded.text,
    status: truncated ? "partial" as const : "complete" as const,
    metadata: { sheets: sheetNames, rows: totalRows, columnsPerRowLimit: MAX_SPREADSHEET_COLUMNS, formulas: "not-executed", truncated },
  };
}

function extractPptx(bytes: Uint8Array) {
  const entries = readZipArchive(bytes);
  const presentation = textFromXmlFile(entries, "ppt/presentation.xml");
  const relationships = textFromXmlFile(entries, "ppt/_rels/presentation.xml.rels");
  const slideIds = collectElements(presentation, "sldId");
  const relationIds = relationshipMap(relationships);
  const output: string[] = [];
  let imageCount = 0;
  let truncated = false;
  for (const [index, slide] of slideIds.slice(0, MAX_DOCUMENT_PAGES).entries()) {
    const relationId = getAttribute(slide, "id");
    const target = relationId ? relationIds.get(relationId) : undefined;
    if (!target) throw new Error("INVALID_OFFICE_RELATIONSHIP");
    const path = officePath("ppt", target);
    const slideXml = textFromXmlFile(entries, path);
    const content = paragraphs(slideXml).join("\n");
    imageCount += collectElements(slideXml, "blip").length;
    output.push(`[Slide ${index + 1}]${content ? `\n${content}` : "\n[Sem texto extraível]"}`);
  }
  if (slideIds.length > MAX_DOCUMENT_PAGES) truncated = true;
  const bounded = boundedText(output.join("\n\n"));
  truncated ||= bounded.truncated;
  return {
    text: bounded.text,
    status: truncated ? "partial" as const : "complete" as const,
    metadata: {
      slides: Math.min(slideIds.length, MAX_DOCUMENT_PAGES),
      imageReferences: imageCount,
      embeddedImagesExtracted: false,
      truncated,
    },
  };
}

function parseCsv(input: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let stoppedEarly = false;
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"' && field.length === 0) {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      if (char === "\r" && input[index + 1] === "\n") index += 1;
      if (rows.length >= MAX_SPREADSHEET_ROWS) {
        stoppedEarly = index < input.length - 1;
        break;
      }
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error("INVALID_CSV");
  if (row.length || field.length) {
    row.push(field);
    rows.push(row);
  }
  const columns = Math.min(
    MAX_SPREADSHEET_COLUMNS,
    rows.reduce((maximum, values) => Math.max(maximum, values.length), 0),
  );
  const truncated = stoppedEarly || rows.length > MAX_SPREADSHEET_ROWS ||
    rows.some((values) => values.length > MAX_SPREADSHEET_COLUMNS);
  const text = rows.slice(0, MAX_SPREADSHEET_ROWS)
    .map((values) => values.slice(0, MAX_SPREADSHEET_COLUMNS).join(" | "))
    .join("\n");
  return { text, rows: Math.min(rows.length, MAX_SPREADSHEET_ROWS), columns, truncated };
}

function decodeRtf(input: string) {
  let output = "";
  const skippedGroups: boolean[] = [];
  let skip = false;
  let unicodeFallback = 1;
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (char === "{") {
      skippedGroups.push(skip);
      continue;
    }
    if (char === "}") {
      skip = skippedGroups.pop() ?? false;
      continue;
    }
    if (char !== "\\") {
      if (!skip) output += char;
      continue;
    }
    const next = input[index + 1];
    if (next === "'" && /^[0-9a-f]{2}$/i.test(input.slice(index + 2, index + 4))) {
      const value = Number.parseInt(input.slice(index + 2, index + 4), 16);
      if (!skip) output += new TextDecoder("windows-1252").decode(Uint8Array.of(value));
      index += 3;
      continue;
    }
    if (next === "\\" || next === "{" || next === "}") {
      if (!skip) output += next;
      index += 1;
      continue;
    }
    if (next === "~") {
      if (!skip) output += "\u00a0";
      index += 1;
      continue;
    }
    if (next === "-" || next === "_") {
      if (!skip) output += next === "-" ? "\u00ad" : "\u2011";
      index += 1;
      continue;
    }
    const control = /^\\([a-z]+)(-?\d+)? ?/i.exec(input.slice(index));
    if (!control) {
      index += 1;
      continue;
    }
    index += control[0].length - 1;
    const word = control[1].toLowerCase();
    const argument = Number(control[2] || 0);
    if (word === "fonttbl" || word === "colortbl" || word === "stylesheet" || word === "info" || word === "pict" || word === "object") {
      skip = true;
    } else if (!skip && (word === "par" || word === "line")) {
      output += "\n";
    } else if (!skip && word === "tab") {
      output += "\t";
    } else if (word === "uc") {
      unicodeFallback = Math.max(0, Math.min(8, argument));
    } else if (!skip && word === "u") {
      output += String.fromCharCode((argument + 65_536) % 65_536);
      index += unicodeFallback;
    }
  }
  return output.replace(/\n{3,}/g, "\n\n").trim();
}

async function extractPdf(bytes: Uint8Array) {
  const { getDocument, OPS } = await import(
    "pdfjs-dist/legacy/build/pdf.mjs"
  );

  const task = getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });
  const document = await task.promise;
  try {
    const pageLimit = Math.min(document.numPages, MAX_DOCUMENT_PAGES);
    const pages: string[] = [];
    let pagesWithText = 0;
    let pagesWithImages = 0;
    for (let pageNumber = 1; pageNumber <= pageLimit; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const text = textContent.items
        .flatMap((item) => "str" in item && item.str ? [item.str] : [])
        .join(" ")
        .trim();
      const operatorList = await page.getOperatorList();
      const hasImages = operatorList.fnArray.some((operation) => [
        OPS.paintImageXObject,
        OPS.paintImageXObjectRepeat,
        OPS.paintInlineImageXObject,
      ].includes(operation));
      if (text) pagesWithText += 1;
      if (hasImages) pagesWithImages += 1;
      pages.push(`[Página ${pageNumber}]${text ? `\n${text}` : "\n[Sem texto extraível]"}`);
      page.cleanup();
    }
    const content = boundedText(pages.join("\n\n"));
    const scanned = pagesWithText === 0 && pagesWithImages > 0;
    const classification = scanned
      ? "scanned-needs-ocr"
      : pagesWithText > 0 && pagesWithImages > 0
        ? "text-and-images"
        : pagesWithText > 0
          ? "text-extractable"
          : "no-extractable-text";
    return {
      text: content.text,
      status: content.truncated || document.numPages > MAX_DOCUMENT_PAGES
        ? "partial" as const
        : scanned || pagesWithText === 0
          ? "partial" as const
          : "complete" as const,
      metadata: {
        pages: document.numPages,
        pagesProcessed: pageLimit,
        pagesWithText,
        pagesWithImages,
        classification,
        needsOcr: scanned,
        ocrImplemented: false,
        truncated: content.truncated || document.numPages > MAX_DOCUMENT_PAGES,
      },
    };
  } finally {
    await document.destroy();
  }
}

async function extractImage(upload: ValidatedUpload) {
  let metadata: Metadata;
  try {
    metadata = await sharp(upload.bytes, {
      failOn: "error",
      limitInputPixels: MAX_IMAGE_PIXELS,
      animated: false,
    }).metadata();
  } catch {
    throw new Error("MALFORMED_IMAGE");
  }
  if (!metadata.width || !metadata.height || metadata.width * metadata.height > MAX_IMAGE_PIXELS) {
    throw new Error("IMAGE_RESOLUTION_LIMIT");
  }
  try {
    await sharp(upload.bytes, {
      failOn: "error",
      limitInputPixels: MAX_IMAGE_PIXELS,
      animated: false,
    }).rotate().resize({
      width: 1_024,
      height: 1_024,
      fit: "inside",
      withoutEnlargement: true,
    }).toBuffer();
  } catch {
    throw new Error("MALFORMED_IMAGE");
  }
  const frames = metadata.pages ?? 1;
  return {
    text: "",
    status: "prepared" as const,
    metadata: {
      width: metadata.width,
      height: metadata.height,
      frames,
      animatedFrameAnalysis: false,
      visualAnalysis: "not-run",
    },
  };
}

export async function processUpload(upload: ValidatedUpload): Promise<ProcessedUpload> {
  let result: {
    text: string;
    status: "complete" | "partial" | "prepared";
    metadata: Record<string, string | number | boolean | null | string[]>;
  };
  if (upload.format === "image") {
    result = await extractImage(upload);
  } else if (upload.format === "pdf") {
    result = await extractPdf(upload.bytes);
  } else if (upload.format === "docx") {
    result = extractDocx(upload.bytes);
  } else if (upload.format === "xlsx") {
    result = extractXlsx(upload.bytes);
  } else if (upload.format === "pptx") {
    result = extractPptx(upload.bytes);
  } else if (upload.format === "rtf") {
    const content = boundedText(decodeRtf(new TextDecoder("utf-8", { fatal: true }).decode(upload.bytes)));
    result = {
      text: content.text,
      status: content.truncated ? "partial" : "complete",
      metadata: { structure: "paragraphs", truncated: content.truncated },
    };
  } else if (upload.format === "csv") {
    const parsed = parseCsv(new TextDecoder("utf-8", { fatal: true }).decode(upload.bytes));
    const content = boundedText(parsed.text);
    result = {
      text: content.text,
      status: content.truncated || parsed.truncated ? "partial" : "complete",
      metadata: { rows: parsed.rows, columns: parsed.columns, formulas: "not-executed", truncated: content.truncated || parsed.truncated },
    };
  } else if (upload.format === "text") {
    const content = boundedText(new TextDecoder("utf-8", { fatal: true }).decode(upload.bytes));
    result = {
      text: content.text,
      status: content.truncated ? "partial" : "complete",
      metadata: { encoding: "utf-8", truncated: content.truncated },
    };
  } else {
    result = {
      text: "",
      status: "prepared",
      metadata: { mediaAnalysis: "not-implemented", transcription: "not-implemented" },
    };
  }

  return {
    ...upload,
    extractedText: result.text,
    processingStatus: result.status,
    processingMetadata: result.metadata,
  };
}
