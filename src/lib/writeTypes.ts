export type WriteKind = 'sales.upsert' | 'day_total.upsert' | 'config.upsert' | 'config.insert' | 'shipment.insert' | 'batch.insert';

export interface SalesRowInput {
  productId: string;
  quantity: number;
  price: number;
}

export interface WriteProposal {
  id: string;
  kind: WriteKind;
  payload: Record<string, unknown>;
  summary: string;
  warnings: string[];
}

export interface WriteDiffRow {
  key: string;
  label: string;
  before: unknown;
  after: unknown;
}

export interface WritePreview {
  previewId: string;
  kind: WriteKind;
  summary: string;
  rows: WriteDiffRow[];
  warnings: string[];
}
