import { inflateRawSync } from "node:zlib";
import {
  MAX_ARCHIVE_ENTRIES,
  MAX_ARCHIVE_ENTRY_BYTES,
  MAX_ARCHIVE_TOTAL_BYTES,
} from "./types";

type ZipEntry = {
  name: string;
  flags: number;
  compression: number;
  compressedSize: number;
  uncompressedSize: number;
  crc: number;
  localOffset: number;
};

const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const CENTRAL_DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_FILE_HEADER = 0x04034b50;

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function findEndRecord(bytes: Buffer) {
  const searchStart = Math.max(0, bytes.length - 22 - 65_535);
  for (let offset = bytes.length - 22; offset >= searchStart; offset -= 1) {
    if (
      bytes.readUInt32LE(offset) === END_OF_CENTRAL_DIRECTORY &&
      offset + 22 + bytes.readUInt16LE(offset + 20) === bytes.length
    ) {
      return offset;
    }
  }
  throw new Error("INVALID_ARCHIVE");
}

function readEntries(bytes: Buffer) {
  const endOffset = findEndRecord(bytes);
  const diskNumber = bytes.readUInt16LE(endOffset + 4);
  const centralDisk = bytes.readUInt16LE(endOffset + 6);
  const diskEntryCount = bytes.readUInt16LE(endOffset + 8);
  const entryCount = bytes.readUInt16LE(endOffset + 10);
  const centralSize = bytes.readUInt32LE(endOffset + 12);
  const centralOffset = bytes.readUInt32LE(endOffset + 16);
  if (
    diskNumber !== 0 ||
    centralDisk !== 0 ||
    diskEntryCount !== entryCount ||
    entryCount === 0xffff ||
    centralSize === 0xffffffff ||
    centralOffset === 0xffffffff ||
    entryCount > MAX_ARCHIVE_ENTRIES ||
    centralOffset + centralSize !== endOffset
  ) {
    throw new Error("INVALID_ARCHIVE");
  }

  const entries: ZipEntry[] = [];
  const names = new Set<string>();
  let totalUncompressed = 0;
  let offset = centralOffset;
  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > endOffset || bytes.readUInt32LE(offset) !== CENTRAL_DIRECTORY_ENTRY) {
      throw new Error("INVALID_ARCHIVE");
    }
    const flags = bytes.readUInt16LE(offset + 8);
    const compression = bytes.readUInt16LE(offset + 10);
    const crc = bytes.readUInt32LE(offset + 16);
    const compressedSize = bytes.readUInt32LE(offset + 20);
    const uncompressedSize = bytes.readUInt32LE(offset + 24);
    const nameLength = bytes.readUInt16LE(offset + 28);
    const extraLength = bytes.readUInt16LE(offset + 30);
    const commentLength = bytes.readUInt16LE(offset + 32);
    const externalAttributes = bytes.readUInt32LE(offset + 38);
    const localOffset = bytes.readUInt32LE(offset + 42);
    const entryEnd = offset + 46 + nameLength + extraLength + commentLength;
    if (
      entryEnd > endOffset ||
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      localOffset === 0xffffffff ||
      (flags & 0x41) !== 0 ||
      ![0, 8].includes(compression) ||
      uncompressedSize > MAX_ARCHIVE_ENTRY_BYTES ||
      localOffset + 30 > centralOffset
    ) {
      throw new Error("INVALID_ARCHIVE");
    }
    let name: string;
    try {
      name = new TextDecoder("utf-8", { fatal: true }).decode(
        bytes.subarray(offset + 46, offset + 46 + nameLength),
      );
    } catch {
      throw new Error("INVALID_ARCHIVE");
    }
    const normalizedName = name.replace(/\\/g, "/");
    const segments = normalizedName.split("/");
    const unixFileType = (externalAttributes >>> 16) & 0xf000;
    if (
      !normalizedName ||
      normalizedName.startsWith("/") ||
      segments.some((segment) => segment === "..") ||
      normalizedName.includes("\0") ||
      unixFileType === 0xa000 ||
      names.has(normalizedName)
    ) {
      throw new Error("INVALID_ARCHIVE");
    }
    names.add(normalizedName);
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_ARCHIVE_TOTAL_BYTES) {
      throw new Error("ARCHIVE_EXPANSION_LIMIT");
    }
    entries.push({
      name: normalizedName,
      flags,
      compression,
      compressedSize,
      uncompressedSize,
      crc,
      localOffset,
    });
    offset = entryEnd;
  }
  if (offset !== centralOffset + centralSize) throw new Error("INVALID_ARCHIVE");
  return { entries, centralOffset };
}

export function readZipArchive(input: Uint8Array) {
  const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  const { entries, centralOffset } = readEntries(bytes);
  const extracted = new Map<string, Uint8Array>();
  for (const entry of entries) {
    const offset = entry.localOffset;
    if (
      bytes.readUInt32LE(offset) !== LOCAL_FILE_HEADER ||
      bytes.readUInt16LE(offset + 6) !== entry.flags ||
      bytes.readUInt16LE(offset + 8) !== entry.compression
    ) {
      throw new Error("INVALID_ARCHIVE");
    }
    const localNameLength = bytes.readUInt16LE(offset + 26);
    const localExtraLength = bytes.readUInt16LE(offset + 28);
    const localNameEnd = offset + 30 + localNameLength;
    const dataStart = localNameEnd + localExtraLength;
    const dataEnd = dataStart + entry.compressedSize;
    if (dataEnd > centralOffset) {
      throw new Error("INVALID_ARCHIVE");
    }
    const localName = bytes.subarray(offset + 30, localNameEnd).toString("utf8").replace(/\\/g, "/");
    if (localName !== entry.name) throw new Error("INVALID_ARCHIVE");
    const compressed = bytes.subarray(dataStart, dataEnd);
    let result: Buffer;
    try {
      result = entry.compression === 0
        ? Buffer.from(compressed)
        : inflateRawSync(compressed, { maxOutputLength: MAX_ARCHIVE_ENTRY_BYTES });
    } catch {
      throw new Error("INVALID_ARCHIVE");
    }
    if (result.length !== entry.uncompressedSize || crc32(result) !== entry.crc) {
      throw new Error("INVALID_ARCHIVE");
    }
    extracted.set(entry.name, result);
  }
  return extracted;
}
