import type { DocNode, RefWarning } from '../types';
import { toEnglishDigits, toPersianDigits } from './persianPolish';

const ORDINALS: Record<string, number> = {
  اول: 1,
  یکم: 1,
  دوم: 2,
  سوم: 3,
  چهارم: 4,
  پنجم: 5,
  ششم: 6,
  هفتم: 7,
  هشتم: 8,
  نهم: 9,
  دهم: 10,
};

const ORDINAL_PATTERN = Object.keys(ORDINALS).join('|');

/**
 * Rule-based scanner that detects prose mentions of tables/figures (e.g., "جدول ۲", "جدول 2",
 * "جدول اول", "شکل ۱", "تصویر دوم") and flags any mention that:
 *  - points to a table/figure number that no longer exists (> totalCount), OR
 *  - belonged to a table/figure the user just deleted/shifted!
 * Never silently mutates user prose — highlights suspects cleanly for manual review.
 */
export function scanTableFigureMentions(
  nodes: DocNode[],
  deletedHint?: { kind: 'table' | 'figure'; deletedNum: number } | null,
): RefWarning[] {
  const tableCount = nodes.filter((n) => n.type === 'table').length;
  const figureCount = nodes.filter((n) => n.type === 'image').length;

  const warnings: RefWarning[] = [];
  const regex = new RegExp(
    `(جدول|شکل|تصویر|نمودار)\\s*(?:شماره\\s*)?([0-9۰-۹]+|${ORDINAL_PATTERN})`,
    'g',
  );

  for (const node of nodes) {
    if (node.type !== 'paragraph' && node.type !== 'heading' && node.type !== 'blockquote') {
      continue;
    }
    let m: RegExpExecArray | null;
    regex.lastIndex = 0;
    while ((m = regex.exec(node.text)) !== null) {
      const noun = m[1];
      const rawNum = m[2];
      const kind: 'table' | 'figure' = noun === 'جدول' ? 'table' : 'figure';
      const mentionedNum = ORDINALS[rawNum] ?? Number(toEnglishDigits(rawNum));
      if (!mentionedNum || Number.isNaN(mentionedNum)) continue;

      const total = kind === 'table' ? tableCount : figureCount;
      const label = kind === 'table' ? 'جدول' : 'شکل';

      if (mentionedNum > total) {
        warnings.push({
          nodeId: node.id,
          matchText: m[0],
          kind,
          mentionedNum,
          reason:
            total === 0
              ? `در متن به «${m[0]}» اشاره شده ولی هیچ ${label}ی در صفحه نیست.`
              : `در متن به «${m[0]}» اشاره شده، اما الان فقط ${toPersianDigits(total)} ${label} وجود دارد.`,
        });
      } else if (
        deletedHint &&
        deletedHint.kind === kind &&
        mentionedNum >= deletedHint.deletedNum
      ) {
        warnings.push({
          nodeId: node.id,
          matchText: m[0],
          kind,
          mentionedNum,
          reason: `چون ${label} ${toPersianDigits(deletedHint.deletedNum)} حذف شد، شماره‌ها تغییر کردند — لطفاً «${m[0]}» را بررسی کنید.`,
        });
      }
    }
  }

  return warnings;
}
