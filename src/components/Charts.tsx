import React, { useMemo, useState } from 'react';
import type {
  ClassBalanceReport,
  ColumnProfile,
  CorrelationMatrix,
} from '../types/analysis';
import { formatNumber, formatTypeLabel } from '../lib/formatters';

interface MissingValuesChartProps {
  columns: ColumnProfile[];
}

export const MissingValuesChart: React.FC<MissingValuesChartProps> = ({ columns }) => {
  const sorted = useMemo(
    () =>
      [...columns]
        .filter((c) => c.missingCount > 0)
        .sort((a, b) => b.missingPct - a.missingPct),
    [columns]
  );

  if (sorted.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-slate-500">
        Zero missing values detected across all {columns.length} columns (including empty strings, NA, N/A, null, ?, and -).
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {sorted.map((col) => {
        const barColor =
          col.missingPct >= 40
            ? 'bg-red-600'
            : col.missingPct >= 5
              ? 'bg-amber-500'
              : 'bg-blue-600';
        const severityLabel =
          col.missingPct >= 40
            ? 'Critical'
            : col.missingPct >= 5
              ? 'Moderate'
              : 'Low';

        return (
          <div key={col.name} className="grid grid-cols-12 items-center gap-3 text-sm">
            <div className="col-span-4 sm:col-span-3 truncate font-mono text-xs text-slate-800" title={col.name}>
              {col.name}
            </div>
            <div className="col-span-5 sm:col-span-6 h-5 bg-slate-100 rounded overflow-hidden flex items-center">
              <div
                className={`h-full ${barColor} transition-all duration-300`}
                style={{ width: `${Math.max(col.missingPct, 1.5)}%` }}
              />
            </div>
            <div className="col-span-3 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
              {col.missingPct.toFixed(1)}% · {col.missingCount.toLocaleString()} ({severityLabel})
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface DistributionExplorerProps {
  columns: ColumnProfile[];
}

export const DistributionExplorer: React.FC<DistributionExplorerProps> = ({ columns }) => {
  const chartableColumns = useMemo(
    () =>
      columns.filter(
        (c) =>
          (c.inferredType === 'numeric' && c.numericStats) ||
          ((c.inferredType === 'categorical' || c.inferredType === 'boolean') &&
            c.categoricalStats &&
            c.categoricalStats.topValues.length > 0)
      ),
    [columns]
  );

  const [selectedName, setSelectedName] = useState<string>(
    chartableColumns[0]?.name ?? ''
  );
  const [hoveredBin, setHoveredBin] = useState<number | null>(null);

  const selectedCol =
    chartableColumns.find((c) => c.name === selectedName) ?? chartableColumns[0];

  if (!selectedCol) {
    return (
      <div className="py-10 text-center text-sm text-slate-500">
        No numeric or categorical distribution charts available for this dataset.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">
            Column Distribution Explorer
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">
            {formatTypeLabel(selectedCol.inferredType)} · {selectedCol.uniqueCount.toLocaleString()} unique · {selectedCol.missingCount.toLocaleString()} missing
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="dist-col-select" className="text-xs font-medium text-slate-600 whitespace-nowrap">
            Inspect column:
          </label>
          <select
            id="dist-col-select"
            value={selectedCol.name}
            onChange={(e) => {
              setSelectedName(e.target.value);
              setHoveredBin(null);
            }}
            className="text-xs font-mono bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 max-w-[240px]"
          >
            {chartableColumns.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name} ({formatTypeLabel(c.inferredType)})
              </option>
            ))}
          </select>
        </div>
      </div>

      {selectedCol.inferredType === 'numeric' && selectedCol.numericStats && (
        <div className="space-y-4">
          {(() => {
            const stats = selectedCol.numericStats!;
            const maxCount = Math.max(...stats.histogram.map((b) => b.count), 1);
            const width = 640;
            const height = 180;
            const padBottom = 28;
            const padTop = 14;
            const chartH = height - padBottom - padTop;
            const barGap = 4;
            const barW = Math.max(
              8,
              (width - barGap * (stats.histogram.length + 1)) / stats.histogram.length
            );

            return (
              <div className="relative">
                <svg
                  viewBox={`0 0 ${width} ${height}`}
                  className="w-full h-48 overflow-visible"
                  role="img"
                  aria-label={`Histogram of ${selectedCol.name}`}
                >
                  <line
                    x1={0}
                    y1={height - padBottom}
                    x2={width}
                    y2={height - padBottom}
                    stroke="#CBD5E1"
                    strokeWidth={1}
                  />
                  {stats.histogram.map((bin, idx) => {
                    const barH = (bin.count / maxCount) * chartH;
                    const x = barGap + idx * (barW + barGap);
                    const y = height - padBottom - barH;
                    const isHovered = hoveredBin === idx;

                    return (
                      <g
                        key={idx}
                        onMouseEnter={() => setHoveredBin(idx)}
                        onMouseLeave={() => setHoveredBin(null)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={x}
                          y={y}
                          width={barW}
                          height={Math.max(barH, 2)}
                          rx={2}
                          fill={isHovered ? '#1D4ED8' : '#2563EB'}
                          fillOpacity={isHovered ? 1 : 0.85}
                        />
                        {(idx === 0 ||
                          idx === stats.histogram.length - 1 ||
                          idx === Math.floor(stats.histogram.length / 2)) && (
                          <text
                            x={x + barW / 2}
                            y={height - 8}
                            textAnchor="middle"
                            fontSize={10}
                            fill="#64748B"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {bin.label.split('–')[0]}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>

                <div className="h-5 text-xs font-mono tabular-nums text-slate-600 flex items-center justify-between border-t border-slate-100 pt-2">
                  {hoveredBin !== null && stats.histogram[hoveredBin] ? (
                    <span>
                      Range: {stats.histogram[hoveredBin].label} · Count:{' '}
                      <strong className="text-slate-900">
                        {stats.histogram[hoveredBin].count.toLocaleString()}
                      </strong>
                    </span>
                  ) : (
                    <span className="text-slate-400">Hover any bar to inspect bin counts</span>
                  )}
                  <span>
                    IQR Outliers: {stats.iqrOutlierCount.toLocaleString()} ({stats.iqrOutlierPct.toFixed(1)}%)
                  </span>
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 pt-2 border-t border-slate-100 text-xs">
            <div>
              <div className="text-slate-500">Mean</div>
              <div className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                {formatNumber(selectedCol.numericStats.mean)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Median</div>
              <div className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                {formatNumber(selectedCol.numericStats.median)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Std Dev</div>
              <div className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                {formatNumber(selectedCol.numericStats.std)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Min</div>
              <div className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                {formatNumber(selectedCol.numericStats.min)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Q1 (25%)</div>
              <div className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                {formatNumber(selectedCol.numericStats.q1)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Q3 (75%)</div>
              <div className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                {formatNumber(selectedCol.numericStats.q3)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Max</div>
              <div className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                {formatNumber(selectedCol.numericStats.max)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Skewness</div>
              <div className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                {formatNumber(selectedCol.numericStats.skew)}
              </div>
            </div>
          </div>
        </div>
      )}

      {(selectedCol.inferredType === 'categorical' || selectedCol.inferredType === 'boolean') &&
        selectedCol.categoricalStats && (
          <div className="space-y-3">
            {selectedCol.categoricalStats.topValues.map((item) => {
              const displayLabel = selectedCol.piiDetected ? '[MASKED_PII]' : item.value;
              return (
                <div key={item.value} className="grid grid-cols-12 items-center gap-3 text-xs">
                  <div
                    className="col-span-4 truncate font-mono text-slate-800"
                    title={displayLabel}
                  >
                    {displayLabel}
                  </div>
                  <div className="col-span-5 h-4 bg-slate-100 rounded overflow-hidden">
                    <div
                      className="h-full bg-slate-800"
                      style={{ width: `${Math.max(item.pct, 1.5)}%` }}
                    />
                  </div>
                  <div className="col-span-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {item.count.toLocaleString()} ({item.pct.toFixed(1)}%)
                  </div>
                </div>
              );
            })}

            {selectedCol.categoricalStats.rareLevelsCount > 0 && (
              <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                Rare levels (&lt;1%):{' '}
                <span className="font-mono tabular-nums text-slate-700">
                  {selectedCol.categoricalStats.rareLevelsCount}
                </span>
                {selectedCol.categoricalStats.rareLevelsSample.length > 0 && !selectedCol.piiDetected
                  ? ` (e.g., ${selectedCol.categoricalStats.rareLevelsSample.slice(0, 4).join(', ')})`
                  : ''}
              </p>
            )}
          </div>
        )}
    </div>
  );
};

interface CorrelationHeatmapProps {
  correlations: CorrelationMatrix;
}

export const CorrelationHeatmap: React.FC<CorrelationHeatmapProps> = ({ correlations }) => {
  const [hovered, setHovered] = useState<{ i: number; j: number } | null>(null);
  const { columns, matrix, strongPairs } = correlations;

  if (columns.length < 2) {
    return (
      <div className="py-10 text-center text-sm text-slate-500">
        At least 2 non-constant numeric columns are required to compute a Pearson correlation matrix.
      </div>
    );
  }

  const getCellStyle = (r: number) => {
    const abs = Math.min(1, Math.abs(r));
    if (r > 0) {
      return {
        backgroundColor: `rgba(37, 99, 235, ${(0.08 + abs * 0.82).toFixed(2)})`,
        color: abs > 0.55 ? '#FFFFFF' : '#0F172A',
      };
    }
    if (r < 0) {
      return {
        backgroundColor: `rgba(220, 38, 38, ${(0.08 + abs * 0.82).toFixed(2)})`,
        color: abs > 0.55 ? '#FFFFFF' : '#0F172A',
      };
    }
    return {
      backgroundColor: '#F8FAFC',
      color: '#475569',
    };
  };

  const displayCols = columns.slice(0, 14);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          Showing Pearson r across {displayCols.length} numeric columns
          {columns.length > 14 ? ` (of ${columns.length} total)` : ''}.
        </span>
        <div className="font-mono tabular-nums text-slate-700 h-4">
          {hovered
            ? `${displayCols[hovered.i]} × ${displayCols[hovered.j]}: r = ${matrix[hovered.i][hovered.j].toFixed(3)}`
            : 'Hover a cell to inspect exact correlation'}
        </div>
      </div>

      <div className="overflow-x-auto pb-2">
        <table className="border-collapse text-[11px] font-mono tabular-nums">
          <thead>
            <tr>
              <th className="p-1.5 text-left font-normal text-slate-400" />
              {displayCols.map((col) => (
                <th
                  key={col}
                  className="p-1.5 font-medium text-slate-700 max-w-[84px] truncate text-center"
                  title={col}
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {displayCols.map((rowCol, i) => (
              <tr key={rowCol}>
                <td
                  className="pr-3 py-1 font-medium text-slate-700 max-w-[120px] truncate text-right"
                  title={rowCol}
                >
                  {rowCol}
                </td>
                {displayCols.map((colCol, j) => {
                  const val = matrix[i][j];
                  const style = getCellStyle(val);
                  return (
                    <td
                      key={colCol}
                      onMouseEnter={() => setHovered({ i, j })}
                      onMouseLeave={() => setHovered(null)}
                      style={style}
                      className="w-12 h-8 text-center border border-white transition-opacity"
                      title={`${rowCol} × ${colCol}: ${val.toFixed(3)}`}
                    >
                      {val.toFixed(2)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {strongPairs.length > 0 && (
        <div className="pt-3 border-t border-slate-100">
          <div className="text-xs font-medium text-slate-700 mb-2">
            Strongest Correlated Pairs (|r| &ge; 0.50)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
            {strongPairs.slice(0, 9).map((pair) => (
              <div
                key={`${pair.colA}-${pair.colB}`}
                className="flex items-center justify-between px-3 py-1.5 bg-slate-50 border border-slate-200 rounded"
              >
                <span className="font-mono truncate mr-2 text-slate-800">
                  {pair.colA} ↔ {pair.colB}
                </span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    pair.r >= 0 ? 'text-blue-700' : 'text-red-700'
                  }`}
                >
                  {pair.r.toFixed(3)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

interface ClassBalanceChartProps {
  classBalances: ClassBalanceReport[];
}

export const ClassBalanceChart: React.FC<ClassBalanceChartProps> = ({ classBalances }) => {
  const [selectedIdx, setSelectedIdx] = useState(0);

  if (classBalances.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-slate-500">
        No low-cardinality categorical or boolean columns (2–20 classes) detected for class balance evaluation.
      </div>
    );
  }

  const current = classBalances[selectedIdx] ?? classBalances[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-slate-600">
          Imbalance Ratio:{' '}
          <span className="font-mono tabular-nums font-semibold text-slate-900">
            {current.imbalanceRatio}:1
          </span>
          {' · '}
          <span className={current.isImbalanced ? 'text-amber-700 font-medium' : 'text-emerald-700 font-medium'}>
            {current.isImbalanced ? 'Imbalanced (>=3:1 or <10% minority)' : 'Relatively balanced'}
          </span>
        </div>

        <select
          value={selectedIdx}
          onChange={(e) => setSelectedIdx(Number(e.target.value))}
          aria-label="Select column for class balance"
          className="text-xs font-mono bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 max-w-[240px]"
        >
          {classBalances.map((cb, idx) => (
            <option key={cb.column} value={idx}>
              {cb.column} ({cb.classes.length} classes)
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2.5">
        {current.classes.map((cls) => (
          <div key={cls.label} className="grid grid-cols-12 items-center gap-3 text-xs">
            <div className="col-span-4 truncate font-mono text-slate-800" title={cls.label}>
              {cls.label}
            </div>
            <div className="col-span-5 h-4 bg-slate-100 rounded overflow-hidden">
              <div
                className={`h-full ${current.isImbalanced ? 'bg-amber-600' : 'bg-emerald-600'}`}
                style={{ width: `${Math.max(cls.pct, 1.5)}%` }}
              />
            </div>
            <div className="col-span-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
              {cls.count.toLocaleString()} ({cls.pct.toFixed(1)}%)
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
