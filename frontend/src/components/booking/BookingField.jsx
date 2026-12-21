export default function BookingField({ label, error, children, wide = false }) {
  return (
    <label className={`flex flex-col gap-1.5 text-sm font-medium text-slate-700 ${wide ? 'sm:col-span-2' : ''}`}>
      <span>{label}</span>
      {children}
      {error && <small className="err">{error.message}</small>}
    </label>
  );
}
