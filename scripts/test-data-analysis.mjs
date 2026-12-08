import assert from "node:assert/strict";
import test from "node:test";
import { analyzeCsv, CsvAnalysisError } from "../src/lib/tools/data-analysis.mjs";

test("analyzes quoted CSV data and derives numeric statistics", () => {
  const result = analyzeCsv(
    "Nome,Valor,Grupo\r\n\"Ana, A.\",10,A\r\nBruno,20,B\r\nCaio,,A\r\n",
  );

  assert.equal(result.rowCount, 3);
  assert.equal(result.columnCount, 3);
  assert.match(result.report, /mínimo=10/);
  assert.match(result.report, /máximo=20/);
  assert.match(result.report, /média=15/);
  assert.match(result.report, /"Ana, A\."/);
  assert.match(result.report, /faltantes=1/);
});

test("supports semicolon-delimited CSV and escaped quotes", () => {
  const result = analyzeCsv('Produto;Nota\r\n"Livro ""A""";4.5\r\n');
  assert.equal(result.rowCount, 1);
  assert.ok(result.report.includes(String.raw`Livro \"A\"`));
  assert.match(result.report, /média=4,5/);
});

test("rejects malformed, oversized, and header-only CSV data", () => {
  assert.throws(() => analyzeCsv("nome,valor\n\"sem fechamento,3"), CsvAnalysisError);
  assert.throws(() => analyzeCsv("nome,valor\n"), CsvAnalysisError);
  assert.throws(() => analyzeCsv(`nome\n${"x".repeat(30_001)}`), CsvAnalysisError);
});
