import { referenceLabel, referenceText, isReference } from './proposalReferences';
import { getImagesMap, dataUrlToUint8Array } from './imageStore';
import { blockPattern, proposalImages, readCells } from './proposalMedia';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { degrees, type Proposal } from '../types';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
function word(name: string, attrs: Record<string, string> = {}) {
  const node = document.createElementNS(W, 'w:' + name);
  for (const [k, v] of Object.entries(attrs)) node.setAttributeNS(W, 'w:' + k, v);
  return node;
}
const elements = (root: Document | Element, name: string) =>
  Array.from(root.getElementsByTagNameNS(W, name));
function run(en: boolean, bold = false, superScript = false) {
  const r = word('r'),
    pr = word('rPr');
  const font = en ? 'Times New Roman' : 'B Zar';
  const val = en ? '20' : '24';
  pr.append(word('rFonts', { ascii: font, hAnsi: font, cs: font, eastAsia: font }));
  if (bold) pr.append(word('b'), word('bCs'));
  pr.append(word('sz', { val }), word('szCs', { val }));
  if (superScript) pr.append(word('vertAlign', { val: 'superscript' }));
  pr.append(word('rtl', { val: en ? '0' : '1' }));
  r.append(pr);
  return r;
}
function textRuns(p: Element, line: string, bold: boolean) {
  // B Zar has a precomposed Persian ezafe glyph but no combining hamza above.
  for (const part of line
    .replace(/هٔ/g, 'ۀ')
    .split(/([\p{Script=Latin}][\p{Script=Latin}\p{M}\x20-\x7e\u2010-\u201f]*)/gu)) {
    if (!part) continue;
    const r = run(/\p{Script=Latin}/u.test(part), bold);
    const t = word('t');
    t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    t.textContent = part;
    r.append(t);
    p.append(r);
  }
}
function direction(p: Element, line: string) {
  const pr = elements(p, 'pPr')[0] ?? word('pPr');
  if (!pr.parentNode) p.prepend(pr);
  const english = /^[^\p{L}]*\p{Script=Latin}/u.test(line);
  elements(pr, 'bidi').forEach((n) => n.remove());
  if (!english) pr.prepend(word('bidi'));
  const jc = elements(pr, 'jc')[0];
  if (!jc) pr.append(word('jc', { val: 'left' }));
  else if (english && jc.getAttributeNS(W, 'val') !== 'center') jc.setAttributeNS(W, 'w:val', 'left');
}

function centered(text: string, keep = false) {
  const p = word('p'),
    pr = word('pPr');
  if (keep) pr.append(word('keepNext'));
  pr.append(word('spacing', { before: '60', after: '60' }), word('jc', { val: 'center' }));
  p.append(pr);
  direction(p, text);
  textRuns(p, text, false);
  return p;
}
function editableTable(raw: string) {
  const rows = readCells(raw);
  if (!rows.length) throw Error('جدول قابل خواندن نیست.');
  const table = word('tbl'),
    pr = word('tblPr'),
    grid = word('tblGrid');
  const width = String(Math.floor(9400 / rows[0].length));
  pr.append(word('bidiVisual'), word('tblW', { type: 'dxa', w: '9400' }), word('jc', { val: 'center' }));
  const borders = word('tblBorders');
  for (const side of ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'])
    borders.append(word(side, { val: 'single', sz: '5', color: '77808A' }));
  pr.append(borders, word('tblLayout', { type: 'fixed' }));
  for (const _ of rows[0]) grid.append(word('gridCol', { w: width }));
  table.append(pr, grid);
  rows.forEach((row, i) => {
    const tr = word('tr');
    if (!i) {
      const props = word('trPr');
      props.append(word('tblHeader'));
      tr.append(props);
    }
    for (const cell of row) {
      const tc = word('tc'),
        properties = word('tcPr');
      properties.append(word('tcW', { w: width, type: 'dxa' }));
      if (!i) properties.append(word('shd', { fill: 'E2E8EB', val: 'clear' }));
      properties.append(word('vAlign', { val: 'center' }));
      tc.append(properties, centered(cell, !i));
      tr.append(tc);
    }
    table.append(tr);
  });
  return table;
}
async function pictures(
  doc: Document,
  fields: Proposal['fields'],
  files: Record<string, Uint8Array>,
  relations: Document,
  types: Document,
) {
  const images = await getImagesMap(proposalImages(fields));
  const base = elements(doc, 'drawing')[0];
  let next = 100;
  const refs = new Map<string, string>();
  return (id: string, alt: string, maxWidth: number, maxHeight: number) => {
    const img = images[id];
    if (!img) throw Error('تصویر پیدا نشد. دوباره آن را بارگذاری کنید.');
    const index = String(next++);
    if (!refs.has(id)) {
      const ext = img.mime === 'image/png' ? 'png' : 'jpeg';
      const target = 'media/proposal' + index + '.' + ext;
      files['word/' + target] = dataUrlToUint8Array(img.dataUrl);
      const root = relations.documentElement;
      const rel = relations.createElementNS(root.namespaceURI, 'Relationship');
      rel.setAttribute('Id', 'rIdProposal' + index);
      rel.setAttribute(
        'Type',
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
      );
      rel.setAttribute('Target', target);
      root.append(rel);
      refs.set(id, 'rIdProposal' + index);
      const override = types.createElementNS(types.documentElement.namespaceURI, 'Override');
      override.setAttribute('PartName', '/word/' + target);
      override.setAttribute('ContentType', img.mime);
      types.documentElement.append(override);
    }
    const drawing = base.cloneNode(true) as Element;
    const scale = Math.min(maxWidth / img.width, maxHeight / img.height) * 12700;
    for (const node of Array.from(drawing.getElementsByTagName('*'))) {
      if (['extent', 'ext'].includes(node.localName)) {
        node.setAttribute('cx', String(Math.round(img.width * scale)));
        node.setAttribute('cy', String(Math.round(img.height * scale)));
      }
      if (['docPr', 'cNvPr'].includes(node.localName)) {
        node.setAttribute('name', alt);
        node.setAttribute('id', index);
        node.setAttribute('descr', alt);
      }
      if (node.localName === 'blip')
        node.setAttributeNS(
          'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
          'r:embed',
          refs.get(id)!,
        );
    }
    const r = word('r');
    r.append(drawing);
    return r;
  };
}
function populate(
  doc: Document,
  { degree, fields }: Proposal,
  picture: Awaited<ReturnType<typeof pictures>>,
) {
  let figureNumber = 0,
    tableNumber = 0;

  const values: Record<string, string> = {
    ...fields,
    degree: degrees[degree],
    discipline: [fields.field, fields.major].filter(Boolean).join(' - '),
  };
  for (const key of ['yes', 'no', 'basic', 'development', 'applied', 'vote0', 'vote1', 'vote2', 'vote3'])
    values[key] = fields[key] || '☐';
  const row = elements(doc, 'tr').find((t) => t.textContent?.includes('{advisor0}'));
  if (row) {
    let last = row;
    for (let i = 1; i < Math.min(10, Number(fields.advisors) || 1); i++) {
      const copy = row.cloneNode(true) as Element;
      if (degree !== 'bachelor') {
        for (const height of elements(copy, 'trHeight')) height.setAttributeNS(W, 'w:val', '500');
      }
      for (const t of elements(copy, 't'))
        t.textContent =
          t.textContent === '1' ? String(i + 1) : (t.textContent?.replace(/0\}/g, i + '}') ?? '');
      last.after(copy);
      last = copy;
    }
  }
  const notes = word('footnotes');
  for (const [id, type] of [
    ['-1', 'separator'],
    ['0', 'continuationSeparator'],
  ]) {
    const note = word('footnote', { id, type }),
      p = word('p'),
      r = word('r');
    r.append(word(type));
    p.append(r);
    note.append(p);
    notes.append(note);
  }
  let count = 0;
  // The sanitized templates have a single text style per paragraph. Leave drawings and page breaks intact.
  for (const source of elements(doc, 'p')) {
    const pattern = elements(source, 't')
      .map((t) => t.textContent)
      .join('');
    if (!pattern) continue;
    if (pattern === '{signature}' || pattern.includes('{studentEthics}')) {
      const ethics = pattern.includes('{studentEthics}');
      const p = centered('');
      if (fields.signatureImage && (!ethics || fields.includeEthics === 'yes')) {
        if (ethics) {
          // Word mirrors paragraph indents in bidi mode. Position the image under the right-hand student label.
          elements(p, 'bidi').forEach((node) => node.remove());
          const pr = elements(p, 'pPr')[0];
          pr.insertBefore(word('ind', { left: '3800' }), elements(pr, 'jc')[0]);
        }
        p.append(
          picture(
            fields.signatureImage,
            'امضای دانشجو',
            degree === 'bachelor' ? 78 : 72,
            degree === 'bachelor' ? 24 : 42,
          ),
        );
      }
      source.before(p);
      source.remove();
      continue;
    }
    if (pattern === 'ردیف') {
      const props = elements(source.parentElement!, 'tcPr')[0];
      const margins = word('tcMar');
      margins.append(word('left', { w: '15', type: 'dxa' }), word('right', { w: '15', type: 'dxa' }));
      props?.append(margins);
    }
    const bold = elements(source, 'b').some((n) => n.getAttributeNS(W, 'val') !== '0');
    const value = pattern.replace(/\{(\w+)\}/g, (_, k: string) =>
      /^(sign\d+|member\d+|approval|teacherEthics)$/.test(k)
        ? ''
        : Object.hasOwn(values, k)
          ? values[k]
          : '',
    );
    const answer = /^\{answer\d+\}$/.test(pattern);
    const bibliography = pattern === (degree === 'bachelor' ? '{answer4}' : '{answer9}');
    let referenceNumber = 0;
    // A block inserted at the end leaves an editing line for the caret.
    const content = answer ? value.trimEnd() : value;
    for (const line of content.split(/\r\n?|\n/)) {
      const matches = answer ? [...line.matchAll(blockPattern)] : [];
      if (!matches.length) {
        writeLine(line);
        continue;
      }
      let pos = 0;
      for (const match of matches) {
        const [, kind, n] = match;
        const before = line.slice(pos, match.index);
        if (before.trim()) writeLine(before);
        const image = kind === 'شکل';
        const number = (image ? ++figureNumber : ++tableNumber).toLocaleString('fa');
        const caption =
          kind + ' ' + number + (fields['caption' + n] ? ' ـ ' + fields['caption' + n] : '');
        if (image) {
          const width = Math.min(100, Math.max(15, Number(fields['width' + n]) || 85));
          const p = centered('', true);
          p.append(picture(fields['figure' + n], caption, 4.66 * width, 525));
          source.before(p, centered(caption));
        } else source.before(centered(caption, true), editableTable(fields['table' + n]));
        pos = match.index! + match[0].length;
      }
      if (line.slice(pos).trim()) writeLine(line.slice(pos));
    }
    function writeLine(line: string) {
      if (bibliography) {
        if (!isReference(line)) return;
        line = referenceLabel(++referenceNumber) + '\u00a0' + referenceText(line);
      }
      const p = word('p');
      const pr = elements(source, 'pPr')[0];
      if (pr) p.append(pr.cloneNode(true));
      direction(p, line);
      for (const part of line.split(/(\[\^\d+\])/g)) {
        const token = /^\[\^(\d+)\]$/.exec(part);
        const content = token && /^\{answer\d+\}$/.test(pattern) ? fields['fn' + token[1]] : undefined;
        if (content === undefined) {
          textRuns(p, part, bold);
          continue;
        }
        const id = String(++count);
        const mark = run(false, false, true);
        mark.append(word('footnoteReference', { id }));
        p.append(mark);
        const note = word('footnote', { id }),
          body = word('p');
        direction(body, content);
        const ref = run(false, false, true);
        ref.append(word('footnoteRef'));
        body.append(ref);
        textRuns(body, ' ' + content, false);
        note.append(body);
        notes.append(note);
      }
      source.before(p);
    }
    source.remove();
  }
  return count ? notes : null;
}

export async function downloadProposal(proposal: Proposal) {
  const response = await fetch('/proposals/' + (proposal.degree === 'bachelor' ? 'b' : 'g') + '.docx');
  if (!response.ok) throw Error('Missing proposal template');
  const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
  const parse = (name: string) => {
    if (!Object.hasOwn(files, name)) throw Error('Missing template part');
    return new DOMParser().parseFromString(strFromU8(files[name]), 'application/xml');
  };
  function save(name: string, node: Node) {
    files[name] = strToU8(
      new XMLSerializer().serializeToString(node).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ''),
    );
  }
  const main = 'word/document.xml';
  const doc = parse(main);
  if (!elements(doc, 'body').length) throw Error('Invalid template');
  // IDs identify notes across the package. Word computes their visible numbers after pagination.
  function numbering() {
    const pr = word('footnotePr');
    pr.append(
      word('numFmt', { val: 'decimal' }),
      word('numStart', { val: '1' }),
      word('numRestart', { val: 'eachPage' }),
    );
    return pr;
  }
  for (const section of elements(doc, 'sectPr')) {
    elements(section, 'footnotePr').forEach((n) => n.remove());
    const anchor = Array.from(section.children).find(
      (n) => !['headerReference', 'footerReference'].includes(n.localName),
    );
    section.insertBefore(numbering(), anchor ?? null);
  }
  const settings = parse('word/settings.xml');
  const defaults = numbering();
  const relPath = 'word/_rels/document.xml.rels';
  const typePath = '[Content_Types].xml';
  const rels = parse(relPath),
    types = parse(typePath);
  const notes = populate(doc, proposal, await pictures(doc, proposal.fields, files, rels, types));
  save(relPath, rels);
  save(typePath, types);
  if (notes) defaults.append(word('footnote', { id: '-1' }), word('footnote', { id: '0' }));
  const compat = elements(settings, 'compat')[0];
  settings.documentElement.insertBefore(defaults, compat ?? null);
  save('word/settings.xml', settings);
  save(main, doc);
  if (notes) {
    save('word/footnotes.xml', notes);
    function append(path: string, tag: string, attrs: Record<string, string>) {
      const xml = parse(path),
        root = xml.documentElement;
      const node = xml.createElementNS(root.namespaceURI, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      root.append(node);
      save(path, xml);
    }
    append('word/_rels/document.xml.rels', 'Relationship', {
      Id: 'rIdFootnotes',
      Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes',
      Target: 'footnotes.xml',
    });
    append('[Content_Types].xml', 'Override', {
      PartName: '/word/footnotes.xml',
      ContentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml',
    });
  }
  const url = URL.createObjectURL(
    new Blob([zipSync(files).slice().buffer], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download =
    (('پروپوزال ' + degrees[proposal.degree] + ' ' + (proposal.fields.title || ''))
      .replace(/[\x00-\x1f\x7f]+/g, '')
      .trim()
      .replace(/[\\/:*?"<>|]/g, '-')
      .replace(/^\.+/, '')
      .slice(0, 100) || 'پروپوزال') + '.docx';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
