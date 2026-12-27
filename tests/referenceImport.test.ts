import { it, expect } from 'vitest';
import { pastedReferences, readCSV, sheetDefaults, sheetReferences } from '../src/lib/referenceImport';

it('keeps paste order, repeats and years, removing only leading bracketed indices', () => {
  expect(pastedReferences('[9] Z [3]\r\n\n [ ۲ ] الف\r[٣] الف\n2024. Item')).toEqual([
    'Z [3]',
    'الف',
    'الف',
    '2024. Item',
  ]);
});
it('reads multiline quoted cells and doubled quotes as one reference', () => {
  const rows = readCSV('\ufeffid,Reference\r\n1,"[3] Lee, ""A""\n2025"\r\n2,Other');
  expect(sheetDefaults(rows)).toEqual({ header: true, column: 1 });
  expect(sheetReferences(rows, true, 1)).toEqual(['Lee, "A" 2025', 'Other']);
});
it('combines bibliographic columns in order, skipping row identifiers', () => {
  const rows = readCSV('ردیف;نویسنده;سال;عنوان\n2;الف;1402;آب');
  expect(sheetReferences(rows, true, -1)).toEqual(['الف, 1402, آب']);
  expect(sheetReferences(rows, true, 3)).toEqual(['آب']);
});
it('rejects incomplete quoted records', () => expect(() => readCSV('ref\n"unclosed')).toThrow());
