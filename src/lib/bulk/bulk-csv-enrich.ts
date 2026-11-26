import type { CSVRow } from "@/lib/bulk/bulk-csv-parser";

export type EnrichCsvRowsFromSheetOptions = {
  apiKey: string;
  model: string;
  siteId?: string;
  siteName: string;
  gridLocations: string[];
  onRowsUpdate?: (rows: CSVRow[]) => void;
};

/**
 * CSV rows stay as the sheet provided them.
 * Titles, slugs, destination URLs, and meta are not rewritten on load.
 */
export async function enrichCsvRowsFromSheet(
  rows: CSVRow[],
  options: EnrichCsvRowsFromSheetOptions,
): Promise<CSVRow[]> {
  const next = rows.map((row) => ({ ...row }));
  options.onRowsUpdate?.(next.map((row) => ({ ...row })));
  return next;
}
