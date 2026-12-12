import { useRef, useState } from 'react';
import { UploadCloud, FileSpreadsheet, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';
import { uploadCsv } from '../api/datasetsApi.js';

const MAX_BYTES = 10 * 1024 * 1024;

export default function CsvUploadButton({ onUploaded, disabled = false }) {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState(null);
  const [uploadedMeta, setUploadedMeta] = useState(null);

  async function processFile(file) {
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Only .csv files are supported.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('File exceeds the 10 MB limit.');
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const dataset = await uploadCsv(file);
      setUploadedMeta({
        name: file.name,
        rows: dataset?.rowCount ?? dataset?.rows ?? null,
      });
      onUploaded(dataset);
    } catch (e) {
      setError(e.message || 'CSV upload failed.');
    } finally {
      setUploading(false);
    }
  }

  function handleChange(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    processFile(file);
  }

  function handleDrop(event) {
    event.preventDefault();
    setDragging(false);
    if (disabled || uploading) return;
    const file = event.dataTransfer.files?.[0];
    processFile(file);
  }

  return (
    <div className="inline-flex flex-col items-end gap-1.5">
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={handleChange}
        aria-label="Upload a CSV file"
      />

      <button
        type="button"
        disabled={disabled || uploading}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && !uploading) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        title="Click or drag & drop a .csv file (up to 10 MB)"
        className={`group relative inline-flex items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs font-medium shadow-sm transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${
          dragging
            ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200 ring-2 ring-emerald-500/30'
            : 'border-slate-700/90 bg-slate-900/90 text-slate-100 hover:border-emerald-500/60 hover:bg-slate-800/95 hover:text-white hover:shadow-emerald-950/30'
        }`}
      >
        <span
          className={`flex h-6 w-6 items-center justify-center rounded-lg border transition-colors ${
            dragging
              ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
              : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400 group-hover:border-emerald-400/40 group-hover:bg-emerald-500/20'
          }`}
        >
          {uploading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <UploadCloud className="h-3.5 w-3.5" />
          )}
        </span>

        <span className="flex flex-col items-start text-left leading-tight">
          <span className="font-semibold tracking-tight">
            {uploading ? 'Indexing CSV...' : dragging ? 'Drop CSV to query' : 'Upload CSV'}
          </span>
          <span className="font-mono text-[10px] text-slate-400 group-hover:text-slate-300">
            .csv &middot; max 10 MB
          </span>
        </span>
      </button>

      {uploadedMeta && !error && (
        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] text-emerald-300">
          <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
          <FileSpreadsheet className="h-3 w-3 shrink-0 text-emerald-400/80" />
          <span className="max-w-[160px] truncate">{uploadedMeta.name}</span>
          {uploadedMeta.rows != null && (
            <span className="text-emerald-400/80">&middot; {uploadedMeta.rows} rows</span>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-300"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}