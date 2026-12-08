import assert from "node:assert/strict";
import { resolve, dirname } from "node:path";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { zipSync } from "fflate";
import sharp from "sharp";

registerHooks({
  resolve(specifier, context, nextResolve) {
    let basePath;
    if (specifier.startsWith("@/")) {
      basePath = resolve(process.cwd(), "src", specifier.slice(2));
    } else if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
      basePath = resolve(dirname(fileURLToPath(context.parentURL)), specifier);
    } else {
      return nextResolve(specifier, context);
    }
    const candidates = [
      basePath,
      `${basePath}.ts`,
      `${basePath}.tsx`,
      `${basePath}.mjs`,
      `${basePath}.js`,
    ];
    const resolvedPath = candidates.find((candidate) => existsSync(candidate));
    if (!resolvedPath) return nextResolve(specifier, context);
    return { url: pathToFileURL(resolvedPath).href, shortCircuit: true };
  },
});

const { validateUpload } = await import("../src/lib/files/validation.ts");
const { processUpload } = await import("../src/lib/files/processing.ts");
const { buildMultimodalContext } = await import("../src/lib/files/context.ts");

function makePdf({ text = "", withImage = false } = {}) {
  const imageObject = withImage
    ? Buffer.concat([
        Buffer.from("4 0 obj\n<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length 3 >>\nstream\n"),
        Buffer.from([40, 100, 180]),
        Buffer.from("\nendstream\nendobj\n"),
      ])
    : undefined;
  const pageResources = withImage
    ? "/Resources << /XObject << /Im1 4 0 R >> >> "
    : "/Resources << /Font << /F1 4 0 R >> >> ";
  const pageContents = withImage
    ? "q 100 0 0 100 0 0 cm /Im1 Do Q"
    : `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const fontObject = withImage
    ? ""
    : "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n";
  const contentId = withImage ? 5 : 5;
  const contentStream = Buffer.from(
    `${contentId} 0 obj\n<< /Length ${Buffer.byteLength(pageContents)} >>\nstream\n${pageContents}\nendstream\nendobj\n`,
  );
  const objects = [
    Buffer.from("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"),
    Buffer.from("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n"),
    Buffer.from(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ${pageResources}/Contents ${contentId} 0 R >>\nendobj\n`),
    Buffer.from(fontObject),
    ...(imageObject ? [imageObject] : []),
    contentStream,
  ].filter((object) => object.length);
  const header = Buffer.from("%PDF-1.4\n");
  let offset = header.length;
  const offsets = [0];
  for (const object of objects) {
    offsets.push(offset);
    offset += object.length;
  }
  const xrefOffset = offset;
  const xref = Buffer.from(
    `xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map((value) => `${String(value).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );
  return Buffer.concat([header, ...objects, xref]);
}

function zip(entries) {
  return Buffer.from(zipSync(Object.fromEntries(
    Object.entries(entries).map(([name, value]) => [name, Buffer.from(value)]),
  )));
}

const image = await sharp({
  create: { width: 2, height: 2, channels: 3, background: { r: 38, g: 82, b: 140 } },
}).png().toBuffer();
const jpeg = await sharp(image).jpeg().toBuffer();
const webp = await sharp(image).webp().toBuffer();
const gif = await sharp(image).gif().toBuffer();

const docx = zip({
  "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
  "word/document.xml": `<w:document xmlns:w="urn:test"><w:body><w:p><w:r><w:t>DOCX fixture text</w:t></w:r></w:p></w:body></w:document>`,
});
const xlsx = zip({
  "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
  "xl/workbook.xml": `<workbook xmlns="urn:test" xmlns:r="urn:relationships"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/><sheet name="Other" sheetId="2" r:id="rId2"/></sheets></workbook>`,
  "xl/_rels/workbook.xml.rels": `<Relationships xmlns="urn:relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml" Type="worksheet"/><Relationship Id="rId2" Target="worksheets/sheet2.xml" Type="worksheet"/></Relationships>`,
  "xl/worksheets/sheet1.xml": `<worksheet xmlns="urn:test"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Header</t></is></c><c r="B1"><v>7</v></c></row></sheetData></worksheet>`,
  "xl/worksheets/sheet2.xml": `<worksheet xmlns="urn:test"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Second sheet</t></is></c></row></sheetData></worksheet>`,
});
const pptx = zip({
  "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
  "ppt/presentation.xml": `<p:presentation xmlns:p="urn:presentation" xmlns:r="urn:relationships"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>`,
  "ppt/_rels/presentation.xml.rels": `<Relationships xmlns="urn:relationships"><Relationship Id="rId1" Target="slides/slide1.xml" Type="slide"/></Relationships>`,
  "ppt/slides/slide1.xml": `<p:sld xmlns:p="urn:presentation"><p:sp><p:txBody><a:p xmlns:a="urn:drawing"><a:r><a:t>Slide fixture text</a:t></a:r></a:p></p:txBody></p:sp></p:sld>`,
});

function makeMedia(brand) {
  const bytes = Buffer.alloc(16);
  bytes.writeUInt32BE(bytes.length, 0);
  bytes.write("ftyp", 4, "ascii");
  bytes.write(brand, 8, "ascii");
  return bytes;
}

async function extract(filename, contentType, bytes) {
  return processUpload(validateUpload(filename, contentType, bytes));
}

for (const [filename, mime, bytes] of [
  ["photo.jpg", "image/jpeg", jpeg],
  ["photo.png", "image/png", image],
  ["photo.webp", "image/webp", webp],
  ["photo.gif", "image/gif", gif],
]) {
  const result = await extract(filename, mime, bytes);
  assert.equal(result.processingStatus, "prepared");
  assert.equal(result.processingMetadata.visualAnalysis, "not-run");
}

const text = await extract("notes.txt", "text/plain", Buffer.from("Plain text fixture"));
assert.match(text.extractedText, /Plain text fixture/);
const markdown = await extract("notes.md", "text/markdown", Buffer.from("# Markdown fixture"));
assert.match(markdown.extractedText, /Markdown fixture/);
const json = await extract("notes.json", "application/json", Buffer.from('{"fixture":true}'));
assert.match(json.extractedText, /fixture/);
const xml = await extract("notes.xml", "application/xml", Buffer.from("<root>XML fixture</root>"));
assert.match(xml.extractedText, /XML fixture/);
const yaml = await extract("notes.yaml", "application/yaml", Buffer.from("fixture: yaml"));
assert.match(yaml.extractedText, /fixture: yaml/);
const rtf = await extract("notes.rtf", "application/rtf", Buffer.from("{\\rtf1 RTF fixture\\par second line}"));
assert.match(rtf.extractedText, /RTF fixture/);

const csv = await extract("table.csv", "text/csv", Buffer.from('name,value\r\n"Alpha, A",2\r\nBeta,3'));
assert.match(csv.extractedText, /Alpha, A \| 2/);
assert.equal(csv.processingMetadata.rows, 3);
const boundedCsv = await extract(
  "large.csv",
  "text/csv",
  Buffer.from(`header,value\n${"row,1\n".repeat(2_100)}`),
);
assert.equal(boundedCsv.processingStatus, "partial");
assert.equal(boundedCsv.processingMetadata.truncated, true);

const pdfText = await extract("text.pdf", "application/pdf", makePdf({ text: "PDF fixture text" }));
assert.equal(pdfText.processingMetadata.classification, "text-extractable");
assert.match(pdfText.extractedText, /PDF fixture text/);
const pdfScanned = await extract("scanned.pdf", "application/pdf", makePdf({ withImage: true }));
assert.equal(pdfScanned.processingMetadata.classification, "scanned-needs-ocr");
assert.equal(pdfScanned.processingMetadata.ocrImplemented, false);

const document = await extract("document.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", docx);
assert.match(document.extractedText, /DOCX fixture text/);
const workbook = await extract("workbook.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xlsx);
assert.match(workbook.extractedText, /Header \| 7/);
assert.match(workbook.extractedText, /Second sheet/);
assert.deepEqual(workbook.processingMetadata.sheets, ["Data", "Other"]);
assert.equal(workbook.processingMetadata.formulas, "not-executed");
const presentation = await extract("slides.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation", pptx);
assert.match(presentation.extractedText, /Slide fixture text/);

const longText = await extract(
  "long.txt",
  "text/plain",
  Buffer.from(`${"general information.\n".repeat(1_200)}needle appears in the final section`),
);
const selectedContext = buildMultimodalContext([longText], "Find the needle");
assert.match(selectedContext.content, /needle appears in the final section/);
assert.match(selectedContext.content, /Parte do conteúdo foi omitida/);
const boundedContext = buildMultimodalContext(Array(5).fill(longText), "general");
assert.ok(boundedContext.content.length <= 80_000);

for (const [filename, mime, bytes] of [
  ["speech.mp3", "audio/mpeg", Buffer.from("ID3fixture")],
  ["speech.wav", "audio/wav", Buffer.from("RIFF0000WAVE")],
  ["speech.m4a", "audio/mp4", makeMedia("M4A ")],
  ["clip.mp4", "video/mp4", makeMedia("isom")],
  ["clip.mov", "video/quicktime", makeMedia("qt  ")],
]) {
  const prepared = await extract(filename, mime, bytes);
  assert.equal(prepared.processingStatus, "prepared");
  assert.equal(prepared.processingMetadata.transcription, "not-implemented");
}

assert.throws(
  () => validateUpload("spoof.png", "image/png", Buffer.from("not an image")),
  /INVALID_IMAGE/,
);
assert.throws(
  () => validateUpload("wrong.txt", "image/png", Buffer.from("plain text")),
  /MIME_TYPE_MISMATCH/,
);
assert.throws(
  () => validateUpload("large.txt", "text/plain", Buffer.alloc(1_000_001)),
  /FILE_TOO_LARGE/,
);
assert.throws(
  () => validateUpload("broken.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", Buffer.from("PK\u0003\u0004broken")),
  /INVALID_ARCHIVE|INVALID_ZIP_ARCHIVE|INVALID_OFFICE_DOCUMENT/,
);
await assert.rejects(
  () => extract("broken.png", "image/png", Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  /MALFORMED_IMAGE/,
);

console.log("Synthetic multimodal file validation and extraction tests passed.");
