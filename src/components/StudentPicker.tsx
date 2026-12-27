import { degrees, type Degree } from '../types';

export function StudentPicker({
  value,
  onChange,
}: {
  value?: Degree;
  onChange: (value?: Degree) => void;
}) {
  return (
    <div className="flex flex-wrap gap-3 items-center justify-center my-3 text-xs text-[var(--ink)]">
      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          className="size-[18px] flex-none accent-[var(--accent)]"
          checked={!!value}
          onChange={(e) => onChange(e.target.checked ? 'bachelor' : undefined)}
        />
        دانشجوی دانشگاه اصفهان
      </label>
      {value && (
        <select
          aria-label="مقطع تحصیلی"
          className="rounded-lg p-2 bg-[var(--bg)] border border-[var(--border)]"
          value={value}
          onChange={(e) => onChange(e.target.value as Degree)}
        >
          {Object.entries(degrees).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
