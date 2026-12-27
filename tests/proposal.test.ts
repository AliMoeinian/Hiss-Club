import { reconcile, sameDocument } from '../src/lib/library';
import { referenceNumbers, referenceText, updateReferences } from '../src/lib/proposalReferences';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { readCells } from '../src/lib/proposalMedia';
import { documents, mediaIds } from '../src/lib/backup';
import { createBlankDoc } from '../src/lib/storage';
import form from '../src/proposal.json';

describe('proposal drafts', () => {
  it('preserves structured fields and legacy documents through the backup schema', () => {
    const note = createBlankDoc();
    const proposal = {
      degree: 'master',
      fields: {
        title: 'پیشنهاده',
        answer0: 'پژوهش[^1]',
        fn1: 'Research',
        m7_11: '✓',
        advisor1: 'استاد دوم',
      },
    };
    const docs = [note, { ...createBlankDoc(), proposal }];
    expect(documents.parse(JSON.parse(JSON.stringify(docs)))).toEqual(docs);
    expect(documents.safeParse([{ ...note, proposal: { ...proposal, degree: 'other' } }]).success).toBe(
      false,
    );
  });

  it.each(['b', 'g'] as const)('keeps the %s Word template in sync with the editor', (key) => {
    const parts = unzipSync(readFileSync('public/proposals/' + key + '.docx'));
    const xml = strFromU8(parts['word/document.xml']);
    for (const title of form[key]) expect(xml.includes(title)).toBe(true);
    expect(xml.match(/\{answer\d+\}/g)).toHaveLength(key === 'b' ? 5 : 9);
    expect(xml.match(/\{m\d+_\d+\}/g) ?? []).toHaveLength(key === 'b' ? 0 : 96);
    if (key === 'g') for (const line of form.charter) expect(xml.includes(line)).toBe(true);
    expect(strFromU8(parts['word/_rels/document.xml.rels'])).not.toContain('TargetMode="External"');
    expect(xml).not.toContain('☑');
  });
});

describe('proposal illustrations and signatures', () => {
  it('includes only the referenced media keys in an archive and deduplicates copies', () => {
    const fields = {
      signatureImage: 'img_sig',
      figure2: 'img_fig',
      caption2: 'img_text',
      answer0: '[[شکل 2]]',
    };
    const doc = { ...createBlankDoc(), proposal: { degree: 'master' as const, fields } };
    expect(mediaIds([doc, doc])).toEqual(['img_sig', 'img_fig']);
    fields.signatureImage = '';
    expect(mediaIds([doc])).toEqual(['img_fig']);
  });
  it('validates the shape of imported tables', () => {
    expect(readCells('[["A","B"],["۱","۲"]]')).toEqual([
      ['A', 'B'],
      ['۱', '۲'],
    ]);
    for (const invalid of ['{}', '[["A"],[]]', '[[false]]', 'broken'])
      expect(readCells(invalid)).toEqual([]);
  });
});

describe('proposal reference numbering', () => {
  it('keeps old multiline drafts readable without numbering empty lines or figures', () => {
    expect(referenceNumbers(['اول', '', '[[شکل 1]]', 'Second', '[[جدول 2]]'])).toEqual([1, 0, 0, 2, 0]);
    expect(referenceText('[۲] متن')).toBe('متن');
  });
  it('moves citations with the referenced rows and leaves footnotes alone', () => {
    const fields = { answer0: '[۱] [2] [^1] [۱۲]', answer4: 'a\nb', fn1: '[٢]' };
    const next = updateReferences(fields, 'answer4', [
      { old: 1, text: 'b' },
      { old: 0, text: 'a' },
    ]);
    expect(next).toEqual({ answer0: '[۲] [۱] [^1] [۱۲]', answer4: 'b\na', fn1: '[۱]' });
  });
  it('removes the deleted citation without pointing it at the following source', () => {
    expect(
      updateReferences({ answer0: '[۱] [۲]', answer9: 'الف\nب' }, 'answer9', [{ old: 1, text: 'ب' }])
        .answer0,
    ).toBe(' [۱]');
  });
});

describe('proposal recovery', () => {
  it('does not report a conflict on replay after journal field normalization', () => {
    const doc = {
      ...createBlankDoc(),
      proposal: { degree: 'master' as const, fields: { title: 'A', answer0: 'B' } },
    };
    const normalized = documents.parse([doc])[0];
    const changed = { ...normalized, title: 'Updated' };
    expect(reconcile([normalized], [changed], [doc])).toEqual({ conflict: false, docs: [changed] });
    const concurrent = {
      ...doc,
      proposal: { ...doc.proposal, fields: { ...doc.proposal.fields, signatureImage: 'img_user' } },
    };
    expect(sameDocument(concurrent, doc)).toBe(false);
    expect(reconcile([normalized], [changed], [concurrent]).docs).toHaveLength(2);
  });
  it('rejects damaged tables and invalid media pointers before importing', () => {
    for (const fields of [
      { table1: 'bad' },
      { figure3: 'https://example.org/a' },
      { signatureImage: 'not-an-id' },
      { advisors: '-1' },
    ]) {
      expect(
        documents.safeParse([{ ...createBlankDoc(), proposal: { degree: 'phd', fields } }]).success,
      ).toBe(false);
    }
  });
});
