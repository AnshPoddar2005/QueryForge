const BARS = [58, 82, 46, 94, 70, 38, 88, 64, 76, 52, 90, 44];

export default function ResultSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading results">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="glass p-5">
            <div className="skeleton h-3 w-24" />
            <div className="skeleton mt-4 h-8 w-32" />
            <div className="skeleton mt-3 h-3 w-20" />
          </div>
        ))}
      </div>

      <div className="glass p-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="skeleton h-3 w-24" />
            <div className="skeleton mt-3 h-5 w-64" />
          </div>
          <div className="skeleton h-9 w-56" />
        </div>
        <div className="mt-8 flex h-[300px] items-end gap-3">
          {BARS.map((h, i) => (
            <div key={i} className="skeleton flex-1 !rounded-t-lg !rounded-b-none" style={{ height: `${h}%`, animationDelay: `${i * 80}ms` }} />
          ))}
        </div>
      </div>

      <div className="glass p-6">
        <div className="skeleton h-4 w-40" />
        <div className="mt-5 space-y-2.5">
          <div className="skeleton h-3.5 w-3/4" />
          <div className="skeleton h-3.5 w-2/3" />
          <div className="skeleton h-3.5 w-1/2" />
        </div>
      </div>
    </div>
  );
}