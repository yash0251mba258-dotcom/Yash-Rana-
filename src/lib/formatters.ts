import type { AdvisorResponse, ColumnType, DatasetProfile } from '../types/analysis';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatNumber(n: number, decimals = 2): string {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 1_000_000 || (Math.abs(n) > 0 && Math.abs(n) < 0.0001)) {
    return n.toExponential(2);
  }
  if (Number.isInteger(n)) return n.toLocaleString();
  return Number(n.toFixed(decimals)).toLocaleString(undefined, {
    maximumFractionDigits: decimals,
  });
}

export function formatTypeLabel(t: ColumnType): string {
  switch (t) {
    case 'numeric':
      return 'Numeric';
    case 'categorical':
      return 'Categorical';
    case 'boolean':
      return 'Boolean';
    case 'datetime':
      return 'Datetime';
    case 'free_text':
      return 'Free Text';
    case 'id':
      return 'Identifier';
  }
}
