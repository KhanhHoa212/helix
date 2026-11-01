import type { MonitoringContext } from "./types";
export interface ReportColumn {
  key: string;
  en: string;
  vi: string;
  type: string;
}
export interface ReportTable {
  key: string;
  en: string;
  vi: string;
  columns: ReportColumn[];
  rows: unknown[][];
  totalCount: number;
}
export interface ReportPreview {
  id: string;
  context: MonitoringContext;
  view: string;
  language: string;
  expiresAt: string;
  tables: ReportTable[];
}
