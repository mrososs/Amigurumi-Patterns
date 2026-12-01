import { afterEach, describe, expect, it } from 'vitest';
import type { Editor } from '@tiptap/core';
import { checkEditor, createTestEditor, docJson } from '../testing/testEditor.ts';
import { findStitchRanges } from './stitchRanges.ts';
import { ARABIC_STITCH_TERMS, ARABIC_TERMS_NOT_MARKED } from './stitchTerms.ts';

const marked = (text: string) => findStitchRanges(text).map((r) => text.slice(r.from, r.to));

describe('Arabic crochet terms and counts', () => {
  it('marks terms after a count and terms inside a bracket group of shorthand only', () => {
    expect(marked('٦ حشو في حلقة سحرية (٦)')).toEqual(['حشو', '(٦)']);
    expect(marked('3 تزايد، 12 حشو، 3 تناقص')).toEqual(['تزايد', 'حشو', 'تناقص']);
    expect(marked('الصف ٣: ( حشو ، تزايد ) *6 (١٨)')).toEqual(['حشو', 'تزايد', '*6', '(١٨)']);
    expect(marked('(2 حشو، تزايد) *6')).toEqual(['حشو', 'تزايد', '*6']);
    expect(marked('٤ منزلقة ثم ٢ سلاسل')).toEqual(['منزلقة', 'سلاسل']);
  });

  it('understands Arabic-Indic and Persian digits in counts and repeats', () => {
    expect(marked('(١٢) *٦ (۱۸)')).toEqual(['(١٢)', '*٦', '(۱۸)']);
    expect(marked('۶ حشو')).toEqual(['حشو']);
  });

  it('never marks the count next to a term, nor a multi-word phrase', () => {
    expect(marked('6 حشو')).toEqual(['حشو']);
    expect(marked('٦ دائرة سحرية')).toEqual([]);
  });

  it('leaves ordinary Arabic sentences alone', () => {
    const prose = [
      'حشو الدمية بالقطن جيداً',
      'اختاري خيطاً أصفر ثم حشو الرأس (اختياري)',
      'أضيفي حشوة إضافية للأذنين',
      'تزايد الطلب على الباترونات هذا العام',
      'ضعي 3 حشوات صغيرة',
      '(حشو الدمية)',
      '(انظري الصورة ٣)',
      'سلاسل الكروشيه من الصف الأول',
      'الحشو يجب أن يكون متساوياً، وبحشو خفيف',
      'اعملي زيادة ثم نقصان في الصف ٥',
    ];
    for (const text of prose) expect(marked(text), text).toEqual([]);
  });

  it('only recognises a count as a bracket group of digits when it is just a number', () => {
    expect(marked('(١٨ غرزة)')).toEqual([]);
    expect(marked('(18)')).toEqual(['(18)']);
  });

  it('keeps English and Arabic rows apart and never overlaps ranges', () => {
    const text = 'R3: (sc, inc) *6 (18) ثم ٦ حشو';
    const ranges = findStitchRanges(text);
    expect(ranges.map((r) => text.slice(r.from, r.to))).toEqual([
      'R3',
      'sc',
      'inc',
      '*6',
      '(18)',
      'حشو',
    ]);
    for (let i = 1; i < ranges.length; i += 1) {
      expect((ranges[i]?.from ?? 0) >= (ranges[i - 1]?.to ?? 0)).toBe(true);
    }
  });

  it('documents a conservative list: single words, none of the excluded everyday words', () => {
    for (const term of ARABIC_STITCH_TERMS) expect(term).not.toMatch(/\s/u);
    for (const excluded of ARABIC_TERMS_NOT_MARKED) {
      expect(ARABIC_STITCH_TERMS).not.toContain(excluded);
    }
  });
});

describe('the helper on an Arabic paragraph', () => {
  let editor: Editor | undefined;
  afterEach(() => {
    editor?.destroy();
    editor = undefined;
  });

  it('marks the terms without changing a single character of the text', async () => {
    const text = 'الصف ٣: ( حشو ، تزايد ) *6 (١٨) حشو الدمية جيداً';
    editor = await createTestEditor(`<p>${text}</p>`);
    editor.commands.setTextSelection(3);
    expect(editor.commands.wrapStitches()).toBe(true);

    const nodes = docJson(editor).content?.[0]?.content ?? [];
    expect(nodes.map((n) => n.text).join('')).toBe(text);
    const stitched = nodes
      .filter((n) => n.marks?.some((m) => m.type === 'stitch'))
      .map((n) => n.text);
    expect(stitched).toEqual(['حشو', 'تزايد', '*6', '(١٨)']);
    expect(checkEditor(editor).valid).toBe(true);
  });
});
