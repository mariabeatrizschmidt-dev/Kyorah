export class CsvAnalysisError extends Error {}

export function analyzeCsv(csv: string): {
  rowCount: number;
  columnCount: number;
  report: string;
};
