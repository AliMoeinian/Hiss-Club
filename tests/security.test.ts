import 'fake-indexeddb/auto';
import { describe, test, expect, vi, afterEach } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { polishPersianText } from '../src/lib/persianPolish';
import { renderMarkdownToHtml } from '../src/lib/markdown';
import { splitFontSpans } from '../src/lib/fonts';
import {
  extractImageIdsFromMarkdown,
  dataUrlToUint8Array,
  saveImageFile,
} from '../src/lib/imageStore';
import { normalizeWorksheetPath, readWorkbook } from '../src/lib/referenceWorkbook';
import { documents } from '../src/lib/backup';
import {
  DEFAULT_SETTINGS,
  loadProfile,
  loadSettings,
  PROFILE_KEY,
  SETTINGS_KEY,
  safeFilename,
} from '../src/lib/storage';
import { fetchSharedNote } from '../src/lib/shareApi';
import { isLiveSupabase, supabase } from '../src/lib/supabase';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function makeStorage(entries: Record<string, string>) {
  return {
    getItem: (k: string) => (Object.hasOwn(entries, k) ? entries[k] : null),
    setItem: (k: string, v: string) => {
      entries[k] = v;
    },
    removeItem: (k: string) => {
      delete entries[k];
    },
  };
}

describe('ReDoS & parser linear-time guarantees', () => {
  test('polishPersianText handles adversarial unclosed tokens in milliseconds', () => {
    const payloads = [
      '![a]('.repeat(2500) + 'x',
      '![a](b'.repeat(2500) + ')',
      '\\begin{a}'.repeat(2500),
      ':::table-latex '.repeat(2500),
      '```a'.repeat(2500),
      '{{font:bnazanin}}a'.repeat(2500),
      'a b '.repeat(3000),
      '\uE000'.repeat(4000) + ' سلام کتاب ها',
    ];
    for (const p of payloads) {
      const t0 = performance.now();
      const res = polishPersianText(p, { digitStyle: 'keep' });
      expect(performance.now() - t0).toBeLessThan(250);
      expect(res.text.length).toBeGreaterThan(0);
    }
  });

  test('markdown links, font spans, and image ID extraction stay linear on adversarial inputs', () => {
    const t0 = performance.now();
    renderMarkdownToHtml('[a](https://'.repeat(2500));
    renderMarkdownToHtml('{{font:bnazanin}}'.repeat(2500));
    expect(splitFontSpans('{{font:bnazanin}}'.repeat(2500)).length).toBeGreaterThan(0);
    expect(extractImageIdsFromMarkdown('!['.repeat(5000))).toEqual([]);
    expect(performance.now() - t0).toBeLessThan(250);
  });

  test('inline code masks markdown links and markers inside backticks', () => {
    const html = renderMarkdownToHtml('`[click](https://evil.example)` و [safe](https://example.org)');
    expect(html).toContain('<code>[click](https://evil.example)</code>');
    expect(html).toContain('<a href="https://example.org" target="_blank" rel="noopener noreferrer">safe</a>');
  });

  test('markdown rejects javascript:, data:, and remote image URIs', () => {
    const html = renderMarkdownToHtml(
      '[bad](javascript:alert(1)) [bad2](data:text/html,<script>x</script>) ![x](https://evil.example/a.png)',
    );
    expect(html).not.toContain('href="javascript:');
    expect(html).not.toContain('href="data:');
    expect(html).not.toContain('<img');
  });
});

describe('XLSX workbook hardening', () => {
  function buildZip(files: Record<string, string>) {
    const encoded: Record<string, Uint8Array> = {};
    for (const [k, v] of Object.entries(files)) encoded[k] = strToU8(v);
    return zipSync(encoded);
  }

  test('rejects DOCTYPE and ENTITY declarations', () => {
    for (const decl of ['<!DOCTYPE x>', '<!ENTITY a "b">']) {
      const zip = buildZip({
        'xl/workbook.xml': `<?xml version="1.0"?>${decl}<workbook><sheets><sheet name="S" r:id="rId1"/></sheets></workbook>`,
        'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="http://x/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
        'xl/worksheets/sheet1.xml': '<worksheet><sheetData/></worksheet>',
      });
      expect(() => readWorkbook(zip)).toThrow();
    }
  });

  test('rejects worksheet path traversal targets', () => {
    expect(normalizeWorksheetPath('../secret.xml')).toBeNull();
    expect(normalizeWorksheetPath('worksheets/../../secret.xml')).toBeNull();
    expect(normalizeWorksheetPath('worksheets\\sheet1.xml')).toBeNull();
    expect(normalizeWorksheetPath('/xl/worksheets/sheet1.xml')).toBe('xl/worksheets/sheet1.xml');
    expect(normalizeWorksheetPath('worksheets/sheet1.xml')).toBe('xl/worksheets/sheet1.xml');
  });

  test('rejects excessive sheet counts and malformed sharedString indices', () => {
    // Minimal DOMParser stub for Node unit-test execution (real XML DOM is also tested in E2E).
    class StubEl {
      constructor(
        public localName: string,
        private attrs: Record<string, string>,
        private kids: StubEl[],
        public textContent: string,
      ) {}
      get attributes() {
        return Object.entries(this.attrs).map(([name, value]) => ({
          name,
          localName: name.includes(':') ? name.split(':')[1] : name,
          value,
        }));
      }
      getAttribute(k: string) {
        return Object.hasOwn(this.attrs, k) ? this.attrs[k] : null;
      }
      getElementsByTagNameNS(_ns: string, tag: string): StubEl[] {
        const out: StubEl[] = [];
        for (const k of this.kids) {
          if (k.localName === tag) out.push(k);
          out.push(...k.getElementsByTagNameNS(_ns, tag));
        }
        return out;
      }
    }
    const parseXml = (src: string): StubEl => {
      const tagRe = /<(\/?)([\w:-]+)([^>]*?)(\/?)>/g;
      const root = new StubEl('#doc', {}, [], '');
      const stack: StubEl[] = [root];
      let lastIdx = 0;
      let m: RegExpExecArray | null;
      while ((m = tagRe.exec(src)) !== null) {
        if (m.index > lastIdx && stack.length > 1) {
          stack[stack.length - 1].textContent += src.slice(lastIdx, m.index);
        }
        lastIdx = m.index + m[0].length;
        if (m[1]) {
          stack.pop();
          continue;
        }
        const attrs: Record<string, string> = {};
        for (const am of m[3].matchAll(/([\w:-]+)="([^"]*)"/g)) attrs[am[1]] = am[2];
        const el = new StubEl(m[2], attrs, [], '');
        (stack[stack.length - 1] as unknown as { kids: StubEl[] }).kids.push(el);
        if (!m[4]) stack.push(el);
      }
      return root;
    };
    vi.stubGlobal('DOMParser', class { parseFromString(s: string) { return parseXml(s); } });

    const manySheets = Array.from({ length: 55 }, (_, i) => `<sheet name="S${i}" r:id="rId1"/>`).join('');
    const zip = buildZip({
      'xl/workbook.xml': `<workbook><sheets>${manySheets}</sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="http://x/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      'xl/worksheets/sheet1.xml': '<worksheet><sheetData/></worksheet>',
    });
    expect(() => readWorkbook(zip)).toThrow(/sheets/i);

    const traversalZip = buildZip({
      'xl/workbook.xml': '<workbook><sheets><sheet name="S" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="http://x/worksheet" Target="../secret.xml"/></Relationships>',
      'xl/worksheets/sheet1.xml': '<worksheet><sheetData/></worksheet>',
    });
    expect(() => readWorkbook(traversalZip)).toThrow(/path/i);

    const badIdxZip = buildZip({
      'xl/workbook.xml': '<workbook><sheets><sheet name="S" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="http://x/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      'xl/sharedStrings.xml': '<sst><si><t>ValidRef</t></si></sst>',
      'xl/worksheets/sheet1.xml':
        '<worksheet><sheetData><row><c r="A1" t="s"><v>999</v></c><c r="B1" t="s"><v>-1</v></c><c r="C1" t="s"><v>0</v></c></row></sheetData></worksheet>',
    });
    const sheets = readWorkbook(badIdxZip);
    expect(sheets).toHaveLength(1);
    expect(sheets[0].rows[0][2]).toBe('ValidRef');
    expect(sheets[0].rows[0][0]).toBeUndefined();
    expect(sheets[0].rows[0][1]).toBeUndefined();
  });

  test('rejects inflated workbook payloads over 24MB even when compressed tiny', () => {
    const hugeXml = '<worksheet><sheetData>' + ' '.repeat(24_500_000) + '</sheetData></worksheet>';
    const zip = buildZip({
      'xl/workbook.xml': '<workbook><sheets><sheet name="S" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="http://x/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      'xl/worksheets/sheet1.xml': hugeXml,
    });
    expect(zip.byteLength).toBeLessThan(100_000);
    expect(() => readWorkbook(zip)).toThrow(/large/i);
  });
});

describe('Storage, backup, image, and sharing hardening', () => {
  test('loadSettings and loadProfile fall back safely on tampered localStorage', () => {
    vi.stubGlobal(
      'localStorage',
      makeStorage({
        [SETTINGS_KEY]: JSON.stringify({
          theme: 'evil" onclick="x',
          paperStyle: 'unknown',
          fontScale: 'huge',
          fontFamily: 'comic-sans',
          measureWidth: 'infinite',
          digitStyle: 'mars',
          spellcheck: 'yes',
        }),
        [PROFILE_KEY]: JSON.stringify({
          name: '  علی\u0000\u0007  ',
          degree: 'admin',
          createdAt: 'not-a-date',
        }),
      }),
    );
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    const prof = loadProfile();
    expect(prof?.name).toBe('علی');
    expect(prof?.degree).toBeUndefined();
    expect(Number.isFinite(Date.parse(prof!.createdAt))).toBe(true);
  });

  test('safeFilename strips control chars, slashes, and leading dots', () => {
    expect(safeFilename('..//evil\u0000:name?.txt', 'docx')).toBe('evil-name-.txt.docx');
    expect(safeFilename('...', 'md')).toBe('یادداشت-هیس.md');
  });

  test('backup schema rejects prototype-pollution keys inside proposal.fields', () => {
    const now = new Date().toISOString();
    const raw = JSON.parse(
      `[{"id":"d1","title":"t","content":"","proposal":{"degree":"master","fields":{"constructor":"x"}},"pinned":false,"wordGoal":100,"createdAt":"${now}","updatedAt":"${now}"}]`,
    );
    expect(documents.safeParse(raw).success).toBe(false);
    const rawProto = JSON.parse(
      `[{"id":"d1","title":"t","content":"","proposal":{"degree":"master","fields":{"__proto__":"x","title":"ok"}},"pinned":false,"wordGoal":100,"createdAt":"${now}","updatedAt":"${now}"}]`,
    );
    const parsedProto = documents.safeParse(rawProto);
    if (parsedProto.success) {
      const fields = parsedProto.data[0].proposal!.fields;
      expect(Object.hasOwn(fields, '__proto__')).toBe(false);
      expect(Object.getPrototypeOf(fields)).toBe(Object.prototype);
      expect(fields.title).toBe('ok');
    }
  });

  test('imageStore rejects spoofed MIME magic bytes and invalid data URLs', async () => {
    const fakePng = new File(['<svg onload=alert(1)></svg>'], 'evil.png', { type: 'image/png' });
    await expect(saveImageFile(fakePng)).rejects.toThrow();
    expect(() => dataUrlToUint8Array('data:image/svg+xml;base64,PHN2Zz4=')).toThrow();
    expect(() => dataUrlToUint8Array('javascript:alert(1)')).toThrow();
  });

  test('Supabase public sharing stays disabled and shareApi rejects unsafe slugs and themes', async () => {
    expect(isLiveSupabase).toBe(false);
    expect(supabase).toBeNull();
    vi.stubGlobal(
      'localStorage',
      makeStorage({
        hissclub_shared_notes_v1: JSON.stringify({
          abcd1234: {
            slug: 'abcd1234',
            title: 'ok',
            content: 'hello',
            theme: 'injected-theme',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            edit_key_hash: '0'.repeat(64),
          },
        }),
      }),
    );
    expect(await fetchSharedNote('__proto__')).toBeNull();
    expect(await fetchSharedNote('constructor')).toBeNull();
    const note = await fetchSharedNote('abcd1234');
    expect(note?.theme).toBe('cream');
  });
});
