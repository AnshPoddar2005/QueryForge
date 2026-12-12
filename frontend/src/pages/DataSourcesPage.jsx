import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Columns,
  Copy,
  Database,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Layers,
  Loader2,
  Network,
  RefreshCw,
  RotateCcw,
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

const IMPORT_STAGES = [
  { key: 'uploading', label: 'Uploading', desc: 'Streaming CSV payload to backend API' },
  { key: 'validating', label: 'Validating', desc: 'Checking CSV structure, headers & row limits' },
  { key: 'inferring', label: 'Inferring schema', desc: 'Detecting column data types & nullability' },
  { key: 'importing', label: 'Importing', desc: 'Executing parameterized batch inserts' },
  { key: 'indexing', label: 'Indexing', desc: 'Registering table in read-only allow-list' },
  { key: 'completed', label: 'Completed', desc: 'Dataset live and ready for NL2SQL queries' },
];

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

function getErrorHint(message) {
  const m = String(message || '').toLowerCase();
  if (m.includes('reach the server') || m.includes('network') || m.includes('fetch')) {
    return 'The Render backend may be waking up from sleep. Wait ~15 seconds and click Retry Import.';
  }
  if (m.includes('10 mb') || m.includes('larger') || m.includes('size')) {
    return 'Split your CSV into smaller chunks under 10 MB (max 5,000 rows and 40 columns).';
  }
  if (m.includes('header') || m.includes('column') || m.includes('parse') || m.includes('csv')) {
    return 'Ensure row 1 has clean, non-empty column headers and standard comma-separated values.';
  }
  return 'Check that your file is a valid UTF-8 .csv with fewer than 5,000 rows, then retry.';
}

export default function DataSourcesPage({ schema, datasets, activeName, loading, onUseDataset, onForget, onUploaded, onRefresh }) {
  const { navigate } = useRouter();
  const fileInputRef = useRef(null);
  const stageTimersRef = useRef([]);

  // Upload & 6-stage import status state
  const [dragging, setDragging] = useState(false);
  const [lastFile, setLastFile] = useState(null);
  const [importJob, setImportJob] = useState(null);
  const [importHistory, setImportHistory] = useState([]);

  // Per-dataset inline drawers & copy state
  const [copiedTable, setCopiedTable] = useState(null);
  const [schemaOpenTable, setSchemaOpenTable] = useState(null);
  const [previewTarget, setPreviewTarget] = useState(null); // { name, isUploaded }
  const [previewState, setPreviewState] = useState({ status: 'idle', rows: [], columns: [], sql: null, ms: null, error: null });
  const [previewSearch, setPreviewSearch] = useState('');

  const ready = schema.status === 'ready' || schema.status === 'refreshing';
  const business = schema.tables.filter((t) => !t.uploaded);
  const columnTotal = business.reduce((sum, t) => sum + t.columns.length, 0);
  const uploadedRowsTotal = datasets.reduce((sum, d) => sum + (Number.isFinite(d.rowCount) ? d.rowCount : 0), 0);
  const defaultActive = activeName === null;

  function clearStageTimers() {
    stageTimersRef.current.forEach((id) => clearTimeout(id));
    stageTimersRef.current = [];
  }

  useEffect(() => () => clearStageTimers(), []);

  async function handleFileUpload(file) {
    if (!file) return;
    clearStageTimers();
    setLastFile(file);

    const startedAt = Date.now();
    const baseJob = {
      id: `${startedAt}-${Math.random().toString(36).slice(2, 6)}`,
      fileName: file.name,
      fileSize: file.size,
      at: startedAt,
    };

    // Client-side pre-checks before network upload
    if (!file.name.toLowerCase().endsWith('.csv')) {
      const failed = {
        ...baseJob,
        status: 'error',
        stageIndex: 1,
        failedStage: 'Validating',
        error: 'Unsupported file format: only .csv files are accepted.',
        hint: 'Export your spreadsheet as Comma-Separated Values (.csv) and try again.',
      };
      setImportJob(failed);
      setImportHistory((prev) => [failed, ...prev].slice(0, 8));
      return;
    }

    if (file.size === 0) {
      const failed = {
        ...baseJob,
        status: 'error',
        stageIndex: 1,
        failedStage: 'Validating',
        error: 'The selected CSV file is empty (0 bytes).',
        hint: 'Choose a CSV file containing a header row and at least one data row.',
      };
      setImportJob(failed);
      setImportHistory((prev) => [failed, ...prev].slice(0, 8));
      return;
    }

    if (file.size > MAX_BYTES) {
      const failed = {
        ...baseJob,
        status: 'error',
        stageIndex: 1,
        failedStage: 'Validating',
        error: `File size (${formatBytes(file.size)}) exceeds the 10 MB limit.`,
        hint: getErrorHint('10 mb'),
      };
      setImportJob(failed);
      setImportHistory((prev) => [failed, ...prev].slice(0, 8));
      return;
    }

    // Stage 0: Uploading -> smoothly advance visual pipeline while backend processes
    setImportJob({
      ...baseJob,
      status: 'running',
      stageIndex: 0,
      error: null,
      hint: null,
    });

    const stageSchedule = [
      { idx: 1, delay: 350 },  // Validating
      { idx: 2, delay: 850 },  // Inferring schema
      { idx: 3, delay: 1450 }, // Importing
      { idx: 4, delay: 2200 }, // Indexing
    ];

    stageSchedule.forEach(({ idx, delay }) => {
      const timerId = setTimeout(() => {
        setImportJob((prev) => (prev && prev.id === baseJob.id && prev.status === 'running' ? { ...prev, stageIndex: idx } : prev));
      }, delay);
      stageTimersRef.current.push(timerId);
    });

    try {
      const dataset = await uploadCsv(file);
      clearStageTimers();
      const durationMs = Date.now() - startedAt;
      const completed = {
        ...baseJob,
        status: 'completed',
        stageIndex: 5,
        tableName: dataset.tableName,
        rowCount: dataset.rowCount ?? 0,
        colCount: dataset.columns?.length ?? 0,
        durationMs,
        at: Date.now(),
      };
      setImportJob(completed);
      setImportHistory((prev) => [completed, ...prev].slice(0, 8));
      onUploaded(dataset);
    } catch (err) {
      clearStageTimers();
      const message = err?.message || 'CSV import failed.';
      setImportJob((prev) => {
        const currentIdx = prev?.stageIndex ?? 0;
        const failed = {
          ...baseJob,
          status: 'error',
          stageIndex: currentIdx,
          failedStage: IMPORT_STAGES[currentIdx]?.label || 'Importing',
          error: message,
          hint: getErrorHint(message),
          at: Date.now(),
        };
        setImportHistory((h) => [failed, ...h].slice(0, 8));
        return failed;
      });
    }
  }

  function handleCopyTableName(tableName) {
    navigator.clipboard?.writeText(tableName);
    setCopiedTable(tableName);
    setTimeout(() => {
      setCopiedTable((cur) => (cur === tableName ? null : cur));
    }, 2000);
  }

  function toggleInlineSchema(tableName) {
    setSchemaOpenTable((cur) => (cur === tableName ? null : tableName));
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
    if (previewTarget?.name === tableName) setPreviewTarget(null);
    if (schemaOpenTable === tableName) setSchemaOpenTable(null);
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
  const isImporting = importJob?.status === 'running';

  return (
    <div>
      <PageHeader
        icon={Database}
        title="Data Sources"
        subtitle="Central hub to upload CSV files, track import stages, inspect schemas, preview data, and manage datasets."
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

      {/* Upload Dropzone & 6-Stage Import Status */}
      <div className="mb-8 grid gap-6 lg:grid-cols-5">
        <section className={`${CARD} flex flex-col justify-between lg:col-span-2`}>
          <SectionTitle aside={<Badge tone="emerald">CSV &middot; max 10 MB</Badge>}>
            Upload CSV file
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
            onClick={() => !isImporting && fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !isImporting) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!isImporting) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (!isImporting) handleFileUpload(e.dataTransfer.files?.[0]);
            }}
            className={`group flex flex-1 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-7 text-center transition-all duration-150 ${
              dragging
                ? 'border-emerald-400 bg-emerald-500/15 ring-2 ring-emerald-500/30'
                : 'border-slate-700/80 bg-slate-950/50 hover:border-emerald-500/50 hover:bg-slate-900/80'
            }`}
          >
            <div className="grid h-11 w-11 place-items-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 transition group-hover:scale-105">
              {isImporting ? <Loader2 className="h-5 w-5 animate-spin" /> : <UploadCloud className="h-5 w-5" />}
            </div>
            <div className="mt-3 text-sm font-semibold text-white">
              {isImporting ? 'Import in progress...' : dragging ? 'Drop CSV to start import' : 'Drag & drop CSV or click to browse'}
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Up to 5,000 rows &middot; 40 columns &middot; 24-hour isolated sandbox
            </p>
            <div className="mt-4">
              <span className={BTN_PRIMARY}>
                <UploadCloud className="h-3.5 w-3.5" />
                Choose CSV File
              </span>
            </div>
          </div>
        </section>

        {/* 6-Stage Import Pipeline Inspector */}
        <section className={`${CARD} flex flex-col lg:col-span-3`}>
          <SectionTitle
            aside={
              <div className="flex items-center gap-2">
                {importJob?.status === 'error' && lastFile && (
                  <button type="button" className={BTN} onClick={() => handleFileUpload(lastFile)}>
                    <RotateCcw className="h-3 w-3 text-emerald-400" />
                    Retry Import
                  </button>
                )}
                {importJob ? (
                  <Badge
                    tone={
                      importJob.status === 'completed'
                        ? 'emerald'
                        : importJob.status === 'error'
                        ? 'rose'
                        : 'amber'
                    }
                  >
                    {importJob.status === 'completed'
                      ? `Completed${importJob.durationMs ? ` (${(importJob.durationMs / 1000).toFixed(1)}s)` : ''}`
                      : importJob.status === 'error'
                      ? `Failed at ${importJob.failedStage}`
                      : IMPORT_STAGES[importJob.stageIndex]?.label}
                  </Badge>
                ) : (
                  <Badge>Awaiting file</Badge>
                )}
              </div>
            }
          >
            Import status pipeline
          </SectionTitle>

          {/* Horizontal 6-stage stepper */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
            {IMPORT_STAGES.map((stage, idx) => {
              const hasJob = Boolean(importJob);
              const isCompleted =
                hasJob && (importJob.status === 'completed' || idx < importJob.stageIndex);
              const isActive =
                hasJob && importJob.status === 'running' && idx === importJob.stageIndex;
              const isFailed =
                hasJob && importJob.status === 'error' && idx === importJob.stageIndex;

              return (
                <div
                  key={stage.key}
                  className={`rounded-xl border p-2.5 transition-all ${
                    isCompleted
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                      : isActive
                      ? 'border-amber-400/50 bg-amber-500/10 text-amber-200 ring-1 ring-amber-400/30'
                      : isFailed
                      ? 'border-rose-500/45 bg-rose-500/10 text-rose-200'
                      : 'border-slate-800/80 bg-slate-950/40 text-slate-500'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold">
                    {isCompleted && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
                    {isActive && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-300" />}
                    {isFailed && <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />}
                    {!isCompleted && !isActive && !isFailed && (
                      <span className="grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full border border-slate-700 text-[9px]">
                        {idx + 1}
                      </span>
                    )}
                    <span className="truncate">{stage.label}</span>
                  </div>
                  <div className="mt-1 line-clamp-2 text-[10px] leading-snug opacity-80">
                    {stage.desc}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Active Job Details / Error Recovery Box */}
          <div className="mt-4 flex-1">
            {!importJob ? (
              <div className="flex h-full items-center gap-3 rounded-xl border border-slate-800/80 bg-slate-950/40 px-4 py-3 text-xs text-slate-400">
                <Clock className="h-4 w-4 shrink-0 text-slate-500" />
                <span>
                  Pipeline stages: <strong className="text-slate-200">Uploading &rarr; Validating &rarr; Inferring schema &rarr; Importing &rarr; Indexing &rarr; Completed</strong>.
                </span>
              </div>
            ) : importJob.status === 'error' ? (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <div>
                      <div className="text-xs font-semibold text-rose-100">
                        {importJob.fileName} ({formatBytes(importJob.fileSize)}) &mdash; {importJob.error}
                      </div>
                      <div className="mt-1 text-xs text-rose-200/80">{importJob.hint}</div>
                    </div>
                  </div>
                  {lastFile && (
                    <button type="button" className={BTN} onClick={() => handleFileUpload(lastFile)}>
                      <RotateCcw className="h-3.5 w-3.5 text-emerald-400" />
                      Retry now
                    </button>
                  )}
                </div>
              </div>
            ) : importJob.status === 'completed' ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3">
                <div className="flex items-center gap-2.5 text-xs">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span className="text-emerald-100">
                    Imported <strong>{importJob.fileName}</strong> as{' '}
                    <code className="rounded bg-slate-950/70 px-1.5 py-0.5 font-mono text-emerald-300">
                      {importJob.tableName}
                    </code>{' '}
                    ({importJob.rowCount} rows &middot; {importJob.colCount} columns)
                  </span>
                </div>
                <button type="button" className={BTN_PRIMARY} onClick={() => onUseDataset(importJob.tableName)}>
                  <Terminal className="h-3.5 w-3.5" />
                  Query dataset
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-300" />
                <span>
                  Processing <strong>{importJob.fileName}</strong> ({formatBytes(importJob.fileSize)}) &mdash;{' '}
                  {IMPORT_STAGES[importJob.stageIndex]?.desc}...
                </span>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Imported CSV Datasets List */}
      <div className="mb-8">
        <SectionTitle aside={<Badge tone="emerald">{datasets.length} imported</Badge>}>
          Imported CSV datasets
        </SectionTitle>

        {datasets.length === 0 ? (
          <EmptyPanel icon={Table} title="No CSV datasets imported yet">
            Upload a .csv file above. Each imported dataset gives you 1-click actions to preview rows, view schema, copy its table name, query it, or delete it.
          </EmptyPanel>
        ) : (
          <ul className="space-y-3">
            {datasets.map((d) => {
              const active = activeName === d.tableName;
              const isPreviewing = previewTarget?.name === d.tableName;
              const isSchemaOpen = schemaOpenTable === d.tableName;
              const isCopied = copiedTable === d.tableName;

              return (
                <li key={d.tableName} className={`${CARD} ${active ? 'border-emerald-500/40' : ''}`}>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex min-w-0 items-start gap-3.5">
                      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-300">
                        <FileSpreadsheet className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-mono text-sm font-semibold text-white">{d.tableName}</span>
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

                        <div className="mt-1 flex flex-wrap items-center gap-2.5 font-mono text-xs text-slate-400">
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
                      </div>
                    </div>

                    {/* 5 Dataset Actions: Preview data | View schema | Copy table name | Query this dataset | Delete dataset */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className={BTN}
                        disabled={!d.available}
                        onClick={() => togglePreview(d.tableName, true)}
                      >
                        {isPreviewing ? <EyeOff className="h-3.5 w-3.5 text-emerald-400" /> : <Eye className="h-3.5 w-3.5" />}
                        {isPreviewing ? 'Hide preview' : 'Preview data'}
                      </button>

                      <button
                        type="button"
                        className={BTN}
                        onClick={() => toggleInlineSchema(d.tableName)}
                      >
                        <Columns className={`h-3.5 w-3.5 ${isSchemaOpen ? 'text-emerald-400' : ''}`} />
                        {isSchemaOpen ? 'Hide schema' : 'View schema'}
                      </button>

                      <button
                        type="button"
                        className={BTN}
                        onClick={() => handleCopyTableName(d.tableName)}
                        title="Copy PostgreSQL table identifier"
                      >
                        {isCopied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                        {isCopied ? 'Copied' : 'Copy table name'}
                      </button>

                      <button
                        type="button"
                        className={BTN_PRIMARY}
                        disabled={!d.available || loading}
                        onClick={() => onUseDataset(d.tableName)}
                      >
                        <Terminal className="h-3.5 w-3.5" />
                        Query this dataset
                      </button>

                      <ConfirmButton icon={Trash2} onConfirm={() => handleDeleteDataset(d.tableName)}>
                        Delete dataset
                      </ConfirmButton>
                    </div>
                  </div>

                  {/* Inline Schema Drawer */}
                  {isSchemaOpen && (
                    <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/75 p-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Network className="h-4 w-4 text-emerald-400" />
                          <span className="font-mono text-xs font-semibold text-white">Schema: {d.tableName}</span>
                          <Badge tone="cyan">{d.columns.length} columns</Badge>
                        </div>
                        <div className="flex items-center gap-2">
                          <button type="button" className={BTN} onClick={() => navigate('/schema')}>
                            Open in Schema Explorer
                          </button>
                          <button type="button" className={BTN} onClick={() => setSchemaOpenTable(null)}>
                            Close
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto rounded-lg border border-slate-800/90">
                        <table className="min-w-full text-left text-xs">
                          <thead className="bg-slate-900 font-mono text-[11px] uppercase tracking-wider text-slate-400">
                            <tr>
                              <th className="border-b border-slate-800 px-3 py-2 font-medium">#</th>
                              <th className="border-b border-slate-800 px-3 py-2 font-medium">Column Name</th>
                              <th className="border-b border-slate-800 px-3 py-2 font-medium">Inferred SQL Type</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/70 font-mono text-[11px]">
                            {d.columns.map((col, i) => (
                              <tr key={col.name} className="hover:bg-slate-900/60">
                                <td className="px-3 py-2 text-slate-500">{i + 1}</td>
                                <td className="px-3 py-2 text-slate-100">{col.name}</td>
                                <td className="px-3 py-2 text-emerald-300">{col.type || 'TEXT'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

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