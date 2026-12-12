import { useRef, useState } from 'react';
import { uploadCsv } from '../api/datasetsApi.js';

const MAX_BYTES = 10 * 1024 * 1024;

export default function CsvUploadButton({ onUploaded, disabled = false }) {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(null);

  async function handleChange(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Please choose a .csv file.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('The file is larger than 10 MB.');
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const dataset = await uploadCsv(file);
      onUploaded(dataset);
    } catch (e) {
      setError(e.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-end">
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
        className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-1.5 font-mono text-xs text-slate-200 transition hover:border-slate-500 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {uploading ? 'Uploading...' : <>&uarr; Upload CSV</>}
      </button>
      {error && (
        <p role="alert" className="mt-1 max-w-xs text-right text-[11px] text-rose-400">
          {error}
        </p>
      )}
    </div>
  );
}
