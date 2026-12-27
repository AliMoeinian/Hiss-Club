import { ReferenceImport } from './ReferenceImport';
import { useState } from 'react';
import { GripVertical, ChevronUp, ChevronDown, Trash2 } from 'lucide-react';
import type { Proposal } from '../types';
import {
  referenceLines,
  referenceNumbers,
  referenceLabel,
  referenceText,
  updateReferences,
} from '../lib/proposalReferences';

export function ProposalReferences({
  fields,
  field,
  onChange,
  selectRow,
}: {
  fields: Proposal['fields'];
  field: string;
  onChange: (f: Proposal['fields']) => void;
  selectRow: (n: number) => void;
}) {
  const lines = referenceLines(fields[field]);
  const rows = lines.map((text, old) => ({ text, old }));
  const numbers = referenceNumbers(lines);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const rowId = (i: number) => (i ? field + '-' + i : field);
  function commit(i: number, focus = true) {
    onChange(updateReferences(fields, field, rows));
    selectRow(i);
    if (focus) requestAnimationFrame(() => document.getElementById(rowId(i))?.focus());
  }
  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= rows.length) return;
    rows.splice(to, 0, rows.splice(from, 1)[0]);
    commit(to);
  }
  function add(i: number) {
    rows.splice(i, 0, { text: '', old: -1 });
    commit(i);
  }
  return (
    <div className="ref-list">
      <p className="text-xs text-[var(--ink-muted)]">
        هر منبع را در یک ردیف بنویسید یا چند منبع را با هم بچسبانید. با جابه‌جایی ردیف‌ها، شمارهٔ منابع و
        ارجاع‌های داخل متن به‌روز می‌شود.
      </p>
      <ReferenceImport
        count={numbers.filter(Boolean).length}
        append={(entries) => {
          while (rows.length && !rows[rows.length - 1].text.trim()) rows.pop();
          const start = rows.length;
          rows.push(...entries.map((text) => ({ text, old: -1 })));
          commit(start);
        }}
      />
      {lines.map((text, i) => (
        <div
          key={i}
          className="ref-row"
          data-over={over === i}
          onDragOver={(e) => {
            if (drag !== null) {
              e.preventDefault();
              setOver(i);
            }
          }}
          onDrop={(e) => {
            if (drag === null) return;
            e.preventDefault();
            move(drag, i);
            setDrag(null);
            setOver(null);
          }}
        >
          <button
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('application/x-hiss-reference', String(i));
              setDrag(i);
            }}
            onDragEnd={() => {
              setDrag(null);
              setOver(null);
            }}
            className="cursor-grab"
            title="بکشید تا جابه‌جا شود"
            aria-label={'جابه‌جایی منبع ' + (i + 1)}
          >
            <GripVertical size={17} />
          </button>
          <strong className="text-[var(--accent)]" dir="ltr">
            {numbers[i] ? referenceLabel(numbers[i]) : '—'}
          </strong>
          <textarea
            dir="auto"
            rows={1}
            id={rowId(i)}
            aria-label={'منبع ' + (i + 1)}
            value={text}
            onFocus={() => selectRow(i)}
            placeholder="متن منبع…"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                add(i + 1);
              }
            }}
            onPaste={(e) => {
              const value = e.clipboardData.getData('text/plain');
              const area = e.currentTarget;
              if (area.selectionStart !== 0 || area.selectionEnd !== text.length) return;
              const parts = referenceLines(value).map(referenceText).filter(Boolean);
              if (!parts.length) return;
              e.preventDefault();
              rows.splice(i, 1, ...parts.map((s, j) => ({ old: j === 0 ? i : -1, text: s })));
              commit(i + parts.length - 1);
            }}
            onChange={(e) => {
              const parts = referenceLines(e.target.value);
              rows.splice(
                i,
                1,
                ...parts.map((s, j) => ({
                  old: j === 0 ? i : -1,
                  text: parts.length > 1 ? referenceText(s) : s,
                })),
              );
              commit(i + parts.length - 1, parts.length > 1);
            }}
          />
          <div className="ref-controls">
            <button
              disabled={!i}
              aria-label={'انتقال منبع ' + (i + 1) + ' به بالا'}
              onClick={() => move(i, i - 1)}
            >
              <ChevronUp size={17} />
            </button>
            <button
              disabled={i === lines.length - 1}
              aria-label={'انتقال منبع ' + (i + 1) + ' به پایین'}
              onClick={() => move(i, i + 1)}
            >
              <ChevronDown size={17} />
            </button>
            <button
              aria-label={'حذف منبع ' + (i + 1)}
              onClick={() => {
                if (text && !confirm('این منبع و ارجاع‌های آن از متن حذف شوند؟')) return;
                rows.splice(i, 1);
                commit(Math.max(0, Math.min(i, rows.length - 1)));
              }}
            >
              <Trash2 size={15} />
            </button>
          </div>
        </div>
      ))}
      <button onClick={() => add(lines.length)}>+ افزودن منبع</button>
    </div>
  );
}
