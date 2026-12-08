const MAX_ROWS = 5_000;
const MAX_COLUMNS = 50;
const MAX_CSV_LENGTH = 30_000;

export class CsvAnalysisError extends Error {
  constructor(message) {
    super(message);
    this.name = "CsvAnalysisError";
  }
}

function detectDelimiter(text) {
  const firstLine = text.split(/\r?\n/, 1)[0] || "";
  const counts = new Map([ [",", 0], [";", 0], ["\t", 0] ]);
  let quoted = false;
  for (let index = 0; index < firstLine.length; index += 1) {
    const character = firstLine[index];
    if (character === '"') {
      if (quoted && firstLine[index + 1] === '"') index += 1;
      else quoted = !quoted;
    } else if (!quoted && counts.has(character)) {
      counts.set(character, counts.get(character) + 1);
    }
  }
  return [...counts].sort((left, right) => right[1] - left[1])[0][0];
}

function parseCsv(text, delimiter) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  let closedQuote = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
          closedQuote = true;
        }
      } else {
        cell += character;
      }
      continue;
    }

    if (character === '"') {
      if (cell.length !== 0 || closedQuote) {
        throw new CsvAnalysisError("O arquivo contém aspas fora de um campo CSV válido.");
      }
      quoted = true;
    } else if (character === delimiter) {
      row.push(cell);
      cell = "";
      closedQuote = false;
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      if (rows.length > MAX_ROWS + 1) {
        throw new CsvAnalysisError(`O arquivo excede o limite de ${MAX_ROWS} linhas.`);
      }
      row = [];
      cell = "";
      closedQuote = false;
    } else {
      if (closedQuote && character.trim() !== "") {
        throw new CsvAnalysisError("O arquivo contém conteúdo após o fechamento de uma aspa CSV.");
      }
      if (!closedQuote) cell += character;
    }
  }

  if (quoted) throw new CsvAnalysisError("O arquivo contém um campo CSV sem fechamento de aspas.");
  row.push(cell);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  if (rows.length < 2) throw new CsvAnalysisError("O arquivo precisa conter cabeçalho e pelo menos uma linha de dados.");
  if (rows.length > MAX_ROWS + 1) {
    throw new CsvAnalysisError(`O arquivo excede o limite de ${MAX_ROWS} linhas.`);
  }

  const headers = rows[0].map((value) => value.trim());
  if (headers.some((value) => !value)) {
    throw new CsvAnalysisError("Todas as colunas precisam ter um nome no cabeçalho.");
  }
  if (headers.length > MAX_COLUMNS) {
    throw new CsvAnalysisError(`O arquivo excede o limite de ${MAX_COLUMNS} colunas.`);
  }

  const seen = new Map();
  const normalizedHeaders = headers.map((header) => {
    const count = (seen.get(header) || 0) + 1;
    seen.set(header, count);
    return count === 1 ? header : `${header}_${count}`;
  });

  const data = rows.slice(1).map((values) => {
    if (values.length > headers.length) {
      throw new CsvAnalysisError("Uma linha contém mais valores que o cabeçalho.");
    }
    return normalizedHeaders.map((_, index) => values[index] ?? "");
  });

  return { headers: normalizedHeaders, data };
}

function parseNumber(value) {
  const normalized = value.trim().replace(/,/g, "");
  if (!/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(value.trim())) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function formatNumber(value) {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 }).format(value);
}

export function analyzeCsv(csv) {
  if (typeof csv !== "string" || !csv.trim()) {
    throw new CsvAnalysisError("O arquivo CSV está vazio.");
  }
  if (csv.length > MAX_CSV_LENGTH) {
    throw new CsvAnalysisError("O arquivo CSV excede o limite de texto permitido.");
  }

  const text = csv.replace(/^\uFEFF/, "");
  const { headers, data } = parseCsv(text, detectDelimiter(text));
  const columns = headers.map((name, columnIndex) => {
    const values = data.map((row) => row[columnIndex].trim());
    const present = values.filter(Boolean);
    const numericValues = present.map(parseNumber);
    const numeric = present.length > 0 && numericValues.every((value) => value !== null);
    const frequencies = new Map();
    for (const value of present) frequencies.set(value, (frequencies.get(value) || 0) + 1);
    const topValues = [...frequencies.entries()]
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      .slice(0, 5);
    const result = {
      name,
      type: numeric ? "numérica" : "texto/categórica",
      missingCount: values.length - present.length,
      topValues,
    };

    if (numeric) {
      const sorted = numericValues.slice().sort((left, right) => left - right);
      const total = numericValues.reduce((sum, value) => sum + value, 0);
      result.numericStats = {
        min: sorted[0],
        max: sorted[sorted.length - 1],
        mean: total / sorted.length,
      };
    }
    return result;
  });

  const lines = [
    `Linhas analisadas: ${data.length}`,
    `Colunas: ${headers.length}`,
    "Resumo por coluna:",
    ...columns.map((column) => {
      const missing = `faltantes=${column.missingCount}`;
      if (column.numericStats) {
        return `- ${column.name} (${column.type}; ${missing}): mínimo=${formatNumber(column.numericStats.min)}, máximo=${formatNumber(column.numericStats.max)}, média=${formatNumber(column.numericStats.mean)}.`;
      }
      const common = column.topValues
        .map(([value, count]) => `${JSON.stringify(value.slice(0, 60))} (${count})`)
        .join(", ");
      return `- ${column.name} (${column.type}; ${missing}): valores frequentes: ${common || "nenhum"}.`;
    }),
    "Amostra de até 5 linhas:",
    ...data.slice(0, 5).map((row, index) =>
      `${index + 1}. ${row.map((value) => JSON.stringify(value.slice(0, 100))).join(" | ")}`
    ),
  ];

  return {
    rowCount: data.length,
    columnCount: headers.length,
    report: lines.join("\n").slice(0, 8_000),
  };
}
