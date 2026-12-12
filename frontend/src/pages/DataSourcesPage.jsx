import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Database,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Layers,
  Loader2,
  Network,
  RefreshCw,
  Search,
  Table,
  Terminal,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { deleteUploadedDataset, previewDatasetRows, uploadCsv } from '../api/datasetsApi.js';
import { timeAgo } from '../lib/format.js';
import { useRouter } from '../shell/router.jsx';
import { BTN, BTN_PRIMARY, Badge, CARD, ConfirmButton, EmptyPanel, INPUT, PageHeader, SectionTitle, StatCard } from '../shell/ui.jsx';

const MAX_BYTES = 10 * 1024 * 1024;
const TTL_MS = 24 * 60 * 60 * 1000;

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTtlRemaining(uploadedAt) {
  if (!uploadedAt) return '24h TTL';
  const remaining = TTL_MS - (Date.now() - uploadedAt);
  if (remaining <= 0) return 'expired';
  const hrs = Math.floor(remaining / (60 * 60 * 1000));
  const mins = Math.floor((remaining % (60 * 60 * 1000)) / (60 * 1000));
  return hrs > 0 ? `${hrs}h ${mins}m left` : `${mins}m left`;
}

export default function DataSourcesPage({ schema, datasets, activeName, loading, onUseDataset, onForget, onUploaded, onRefresh }) {
  const { navigate } = useRouter();
  const fileInputRef = useRef(null);

  // Upload & import status state
  const [dragging, setDragging] = useState(false);
  const [importJob, setImportJob] = useState(null); // { status: 'validating'|'uploading'|'success'|'error', fileName, fileSize, step, detail, tableName, rowCount, colCount, at }
  const [importHistory, setImportHistory] = useState([]);

  // Preview state
  const [previewTarget, setPreviewTarget] = useState(null); // { name, isUploaded }
  const [previewState, setPreviewState] = useState({ status: 'idle', rows: [], columns: [], sql: null, ms: null, error: null });
  const [previewSearch, setPreviewSearch] = useState('');

  const ready = schema.status === 'ready' || schema.status === 'refreshing';
  const business = schema.tables.filter((t) => !t.uploaded);
  const columnTotal = business.reduce((sum, t) => sum + t.columns.length, 0);
  const uploadedRowsTotal = datasets.reduce((sum, d) => sum + (Number.isFinite(d.rowCount) ? d.rowCount : 0), 0);
  const defaultActive = activeName === null;

  async function handleFileUpload(file) {
    if (!file) return;
    const baseJob = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fileName: file.name,
      fileSize: file.size,
      at: Date.now(),
    };

    if (!file.name.toLowerCase().endsWith('.csv')) {
      const failed = { ...baseJob, status: 'error', step: 'Validation failed', detail: 'Only .csv files are supported.' };
      setImportJob(failed);
      setImportHistory((prev) => [failed, ...prev].slice(0, 8));
      return;
    }

    if (file.size > MAX_BYTES) {
      const failed = { ...baseJob, status: 'error', step: 'Validation failed', detail: `File (${formatBytes(file.size)}) exceeds the 10 MB limit.` };
      setImportJob(failed);
      setImportHistory((prev) => [failed, ...prev].slice(0, 8));
      return;
    }

    setImportJob({
      ...baseJob,
      status: 'uploading',
      step: 'Parsing CSV & creating PostgreSQL table...',
      detail: 'Validating headers, inferring column types, and running parameterized batch inserts.',
    });

    try {
      const dataset = await uploadCsv(file);
      const completed = {
        ...baseJob,
        status: 'success',
        step: 'Import complete',
        detail: `Indexed as ${dataset.tableName} (${dataset.rowCount ?? 0} rows, ${dataset.columns?.length ?? 0} columns)`,
        tableName: dataset.tableName,
        rowCount: dataset.rowCount ?? 0,
        colCount: dataset.columns?.length ?? 0,
        at: Date.now(),
      };
      setImportJob(completed);
      setImportHistory((prev) => [completed, ...prev].slice(0, 8));
      onUploaded(dataset);
    } catch (err) {
      const failed = {
        ...baseJob,
        status: 'error',
        step: 'Import failed',
        detail: err?.message || 'Could not import CSV dataset.',
        at: Date.now(),
      };
      setImportJob(failed);
      setImportHistory((prev) => [failed, ...prev].slice(0, 8));
    }
  }

  async function togglePreview(name, isUploaded) {
    if (previewTarget?.name === name) {
      setPreviewTarget(null);
      setPreviewState({ status: 'idle', rows: [], columns: [], sql: null, ms: null, error: null });
      setPreviewSearch('');
      return;
    }

    setPreviewTarget({ name, isUploaded });
    setPreviewSearch('');
    setPreviewState({ status: 'loading', rows: [], columns: [], sql: null, ms: null, error: null });

    try {
      const res = await previewDatasetRows(name, isUploaded);
      const cols = res.columns && res.columns.length > 0 ? res.columns : res.rows[0] ? Object.keys(res.rows[0]) : [];
      setPreviewState({
        status: 'ready',
        rows: res.rows,
        columns: cols,
        sql: res.sql,
        ms: res.ms,
        error: null,
      });
    } catch (err) {
      setPreviewState({
        status: 'error',
        rows: [],
        columns: [],
        sql: null,
        ms: null,
        error: err?.message || 'Could not load dataset preview.',
      });
    }
  }

  async function handleDeleteDataset(tableName) {
    if (previewTarget?.name === tableName) {
      setPreviewTarget(null);
    }
    await deleteUploadedDataset(tableName);
    onForget(tableName);
    onRefresh();
  }

  const filteredPreviewRows = useMemo(() => {
    const q = previewSearch.trim().toLowerCase();
    if (!q) return previewState.rows;
    return previewState.rows.filter((row) =>
      Object.values(row ?? {}).some((val) => String(val ?? '').toLowerCase().includes(q)),
    );
  }, [previewState.rows, previewSearch]);

  const busy = schema.status === 'loading' || schema.status === 'refreshing';

  return (
    <div>
      <PageHeader
        icon={Database}
        title="Data Sources"
        subtitle="Central hub to upload CSV datasets, inspect import status, preview rows, and manage connected tables."
        actions={
          <button type="button" className={BTN} onClick={onRefresh} disabled={busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Refresh Schema
          </button>
        }
      />

      {/* Summary KPI Strip */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={Database}
          label="Connected sources"
          value={1 + datasets.length}
          hint={`1 PostgreSQL DB + ${datasets.length} CSV`}
        />
        <StatCard
          icon={Layers}
          label="Total queryable tables"
          value={ready ? schema.tables.length : '\u2014'}
          hint={`${business.length} built-in \u00b7 ${datasets.length} uploaded`}
        />
        <StatCard
          icon={FileSpreadsheet}
          label="Imported CSV rows"
          value={uploadedRowsTotal.toLocaleString('en-US')}
          hint="across active CSV uploads"
        />
        <StatCard
          icon={CheckCircle2}
          label="Active target"
          value={activeName ? activeName : 'nl2sql (default)'}
          hint={activeName ? 'CSV dataset selected' : 'Built-in PostgreSQL'}
        />
      </div>

      {/* Upload Dropzone & Live Import Status */}
      <div className="mb-8 grid gap-6 lg:grid-cols-5">
        <section className={`${CARD} lg:col-span-3`}>
          <SectionTitle aside={<Badge tone="emerald">CSV &middot; max 10 MB &middot; 5,000 rows</Badge>}>
            Upload CSV dataset
          </SectionTitle>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              handleFileUpload(file);
            }}
          />

          <div
            role="button"
            tabIndex={0}
            onClick={() => importJob?.status !== 'uploading' && fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && importJob?.status !== 'uploading') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (importJob?.status !== 'uploading') {
                handleFileUpload(e.dataTransfer.files?.[0]);
              }
            }}
            className={`group flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-all duration-150 ${
              dragging
                ? 'border-emerald-400 bg-emerald-500/15 ring-2 ring-emerald-500/30'
                : 'border-slate-700/80 bg-slate-950/50 hover:border-emerald-500/50 hover:bg-slate-900/80'
            }`}
          >
            <div className="grid h-12 w-12 place-items-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 transition group-hover:scale-105">
              {importJob?.status === 'uploading' ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : (
                <UploadCloud className="h-6 w-6" />
              )}
            </div>
            <div className="mt-3 text-sm font-semibold text-white">
              {importJob?.status === 'uploading'
                ? `Importing ${importJob.fileName}...`
                : dragging
                ? 'Drop CSV file to import'
                : 'Click to choose a CSV file or drag & drop here'}
            </div>
            <p className="mt-1 max-w-md text-xs text-slate-400">
              Automatically infers column types, creates an isolated read-only table in PostgreSQL, and expires after 24 hours.
            </p>
            <div className="mt-4">
              <span className={BTN_PRIMARY}>
                <UploadCloud className="h-3.5 w-3.5" />
                Select .csv file
              </span>
            </div>
          </div>
        </section>

        {/* Import Status Inspector */}
        <section className={`${CARD} flex flex-col lg:col-span-2`}>
          <SectionTitle
            aside={
              importJob ? (
                <Badge tone={importJob.status === 'success' ? 'emerald' : importJob.status === 'error' ? 'rose' : 'amber'}>
                  {importJob.status}
                </Badge>
              ) : (
                <Badge>idle</Badge>
              )
            }
          >
            Import status
          </SectionTitle>

          {!importJob ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-slate-800/80 bg-slate-950/40 p-5 text-center">
              <Clock className="h-6 w-6 text-slate-500" />
              <div className="mt-2 text-xs font-medium text-slate-300">Ready for CSV import</div>
              <p className="mt-1 text-xs text-slate-500">
                Upload a file on the left to inspect validation, schema inference, and PostgreSQL indexing progress.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div
                className={`rounded-xl border p-3.5 ${
                  importJob.status === 'success'
                    ? 'border-emerald-500/30 bg-emerald-500/10'
                    : importJob.status === 'error'
                    ? 'border-rose-500/30 bg-rose-500/10'
                    : 'border-amber-500/30 bg-amber-500/10'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {importJob.status === 'success' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />}
                  {importJob.status === 'error' && <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />}
                  {importJob.status === 'uploading' && <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-amber-300" />}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-white">
                      {importJob.fileName} <span className="font-mono font-normal text-slate-400">({formatBytes(importJob.fileSize)})</span>
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-slate-200">{importJob.step}</div>
                    <div className="mt-1 font-mono text-[11px] text-slate-300/90">{importJob.detail}</div>
                  </div>
                </div>
              </div>

              {importHistory.length > 1 && (
                <div>
                  <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-500">Recent import log</div>
                  <ul className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                    {importHistory.slice(1).map((item) => (
                      <li key={item.id} className="flex items-center gap-2 rounded-lg border border-slate-800/80 bg-slate-950/50 px-2.5 py-1.5 text-xs">
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${item.status === 'success' ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                        <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-300">{item.fileName}</span>
                        <span className="font-mono text-[10px] text-slate-500">{timeAgo(item.at)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Imported CSV Datasets List */}
      <div className="mb-8">
        <SectionTitle aside={<Badge tone="emerald">{datasets.length} imported</Badge>}>
          Imported CSV datasets
        </SectionTitle>

        {datasets.length === 0 ? (
          <EmptyPanel icon={Table} title="No CSV datasets imported yet">
            Use the upload dropzone above to import a .csv file. Imported datasets appear here with row/column counts, instant data preview, and delete controls.
          </EmptyPanel>
        ) : (
          <ul className="space-y-3">
            {datasets.map((d) => {
              const active = activeName === d.tableName;
              const isPreviewing = previewTarget?.name === d.tableName;
              return (
                <li key={d.tableName} className={`${CARD} ${active ? 'border-emerald-500/40' : ''}`}>
                  <div className="flex flex-wrap items-start gap-4">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-300">
                      <FileSpreadsheet className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="truncate font-mono text-sm font-semibold text-white">{d.tableName}</div>
                        {active && (
                          <Badge tone="emerald">
                            <Check className="h-3 w-3" />
                            active
                          </Badge>
                        )}
                        <Badge tone={d.available ? 'slate' : 'amber'}>
                          <Clock className="h-3 w-3" />
                          {d.available ? formatTtlRemaining(d.uploadedAt) : 'expired on server'}
                        </Badge>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-xs text-slate-400">
                        <span>{d.rowCount != null ? `${d.rowCount.toLocaleString('en-US')} rows` : 'rows unknown'}</span>
                        <span>&middot;</span>
                        <span>{d.columns.length} columns</span>
                        {d.uploadedAt && (
                          <>
                            <span>&middot;</span>
                            <span>imported {timeAgo(d.uploadedAt)}</span>
                          </>
                        )}
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {d.columns.slice(0, 10).map((c) => (
                          <Badge key={c.name}>
                            {c.name}
                            {c.type ? <span className="text-slate-500"> {c.type}</span> : null}
                          </Badge>
                        ))}
                        {d.columns.length > 10 && <Badge>+{d.columns.length - 10} more</Badge>}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className={BTN}
                        disabled={!d.available}
                        onClick={() => togglePreview(d.tableName, true)}
                      >
                        {isPreviewing ? <EyeOff className="h-3.5 w-3.5 text-emerald-400" /> : <Eye className="h-3.5 w-3.5" />}
                        {isPreviewing ? 'Hide preview' : 'Preview'}
                      </button>
                      <ConfirmButton icon={Trash2} onConfirm={() => handleDeleteDataset(d.tableName)}>
                        Delete
                      </ConfirmButton>
                      <button
                        type="button"
                        className={BTN_PRIMARY}
                        disabled={!d.available || loading}
                        onClick={() => onUseDataset(d.tableName)}
                      >
                        <Terminal className="h-3.5 w-3.5" />
                        Query in Analyzer
                      </button>
                    </div>
                  </div>

                  {/* Inline Dataset Preview Drawer */}
                  {isPreviewing && (
                    <DatasetPreviewPanel
                      tableName={d.tableName}
                      previewState={previewState}
                      search={previewSearch}
                      onSearchChange={setPreviewSearch}
                      filteredRows={filteredPreviewRows}
                      onClose={() => setPreviewTarget(null)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Built-in PostgreSQL Data Source */}
      <SectionTitle aside={<Badge tone="cyan">built-in</Badge>}>Default database</SectionTitle>
      <section className={`${CARD} ${defaultActive ? 'border-emerald-500/30' : ''}`}>
        <div className="flex flex-wrap items-start gap-4">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-300">
            <Database className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="text-sm font-semibold text-white">PostgreSQL &middot; nl2sql</div>
              <Badge tone="cyan">read-only</Badge>
              {defaultActive && (
                <Badge tone="emerald">
                  <Check className="h-3 w-3" />
                  active
                </Badge>
              )}
            </div>
            <div className="mt-1 font-mono text-xs text-slate-400">
              {ready ? `${business.length} tables \u00b7 ${columnTotal} columns` : 'Loading schema...'}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {business.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => togglePreview(t.name, false)}
                  title={`Click to preview ${t.name}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-800/60 px-2.5 py-0.5 font-mono text-[11px] text-slate-300 transition hover:border-emerald-500/50 hover:text-white"
                >
                  <Eye className="h-3 w-3 text-emerald-400" />
                  {t.name} &middot; {t.columns.length} cols
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN} onClick={() => navigate('/schema')}>
              <Network className="h-3.5 w-3.5" />
              Schema
            </button>
            <button type="button" className={BTN_PRIMARY} onClick={() => onUseDataset(null)}>
              <Terminal className="h-3.5 w-3.5" />
              Use in Analyzer
            </button>
          </div>
        </div>

        {previewTarget && !previewTarget.isUploaded && (
          <DatasetPreviewPanel
            tableName={previewTarget.name}
            previewState={previewState}
            search={previewSearch}
            onSearchChange={setPreviewSearch}
            filteredRows={filteredPreviewRows}
            onClose={() => setPreviewTarget(null)}
          />
        )}
      </section>
    </div>
  );
}

function DatasetPreviewPanel({ tableName, previewState, search, onSearchChange, filteredRows, onClose }) {
  return (
    <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/75 p-4">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Eye className="h-4 w-4 text-emerald-400" />
          <span className="font-mono text-xs font-semibold text-white">Preview: {tableName}</span>
          {previewState.status === 'ready' && (
            <Badge tone="emerald">
              showing {filteredRows.length} of {previewState.rows.length} rows
            </Badge>
          )}
          {previewState.ms != null && <span className="font-mono text-[11px] text-slate-500">{previewState.ms} ms</span>}
        </div>

        <div className="ml-auto flex items-center gap-2">
          {previewState.status === 'ready' && previewState.rows.length > 0 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
              <input
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Filter rows..."
                className={`${INPUT} !py-1 !pl-8 !text-xs`}
              />
            </div>
          )}
          <button type="button" className={BTN} onClick={onClose}>
            Close
          </button>
        </div>
      </div>

      {previewState.status === 'loading' && (
        <div className="flex items-center gap-2 py-6 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
          Fetching sample rows from PostgreSQL...
        </div>
      )}

      {previewState.status === 'error' && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{previewState.error}</span>
        </div>
      )}

      {previewState.status === 'ready' && filteredRows.length === 0 && (
        <div className="py-4 text-center text-xs text-slate-500">No rows match the current filter.</div>
      )}

      {previewState.status === 'ready' && filteredRows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-800/90">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-slate-900 font-mono text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                {previewState.columns.map((col) => (
                  <th key={col} className="whitespace-nowrap border-b border-slate-800 px-3 py-2 font-medium">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono text-[11px] text-slate-200">
              {filteredRows.map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-900/60">
                  {previewState.columns.map((col) => (
                    <td key={col} className="max-w-[240px] truncate whitespace-nowrap px-3 py-2">
                      {row?.[col] === null || row?.[col] === undefined ? (
                        <span className="text-slate-600">NULL</span>
                      ) : (
                        String(row[col])
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}