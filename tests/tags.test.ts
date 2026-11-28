import { describe, expect, it } from 'vitest';
import { emptyRecitation, type Recitation, recitationIssues, toReciterCode } from '../src/standard/recitation';
import { findReciter, isSurahNumber, surahNumbers, toggleWajh } from '../src/standard/registry';
import { albumOf, artistOf, emptyTagOverrides, fileTags, recitationTags, surahTitle } from '../src/standard/tags';
import { surah } from './helpers';

const recitation: Recitation = {
  ...emptyRecitation,
  reciter: findReciter('ibrahim-dosari') ?? null,
  wajhs: ['tawassut_al_munfasil'],
  producerCode: 'SC',
  producerName: 'المركز السعودي للتلاوات',
  year: '1447',
};

describe('tags', () => {
  it("writes the standard's examples", () => {
    expect(surahTitle(surah(1))).toBe('001 - Al-Fatihah (The Opening) سورة الفاتحة');
    expect(albumOf(recitation)).toBe('المصحف المرتل برواية حفص عن عاصم بالتوسط');
  });

  it('names the reciter in Arabic and in English, as the registry gives them', () => {
    expect(artistOf(recitation)).toBe('إبراهيم الدوسري - Ibrahim Aldosari');
    expect(artistOf({ ...recitation, reciter: findReciter('zafar-qulaib') ?? null })).toBe('ظفر القليب');
  });

  it('names the album by the style, the riwayah and each wajh', () => {
    expect(albumOf({ ...recitation, style: 'mujawwad', riwayah: 'qalun_an_nafi', wajhs: ['qasr_al_munfasil', 'silat_meem_al_jama'] })).toBe(
      'المصحف المجود برواية قالون عن نافع بقصر المنفصل مع صلة ميم الجمع',
    );
    expect(albumOf({ ...recitation, wajhs: ['jama'] })).toBe('المصحف المرتل بجمع رواية حفص عن عاصم');
    expect(albumOf({ ...recitation, wajhs: [] })).toBe('المصحف المرتل برواية حفص عن عاصم');
  });

  it('has a title for each of the 114 surahs, numbered in order', () => {
    for (const number of surahNumbers) expect(surahTitle(number)).toMatch(new RegExp(`^${String(number).padStart(3, '0')} - .+ سورة .+$`));
  });

  it('lets a field be changed, and falls back when it is emptied', () => {
    const tags = recitationTags(recitation, { ...emptyTagOverrides, album: ' مصحف الحرم ', genre: '' }, null);
    expect(tags.album).toBe('مصحف الحرم');
    expect(tags.genre).toBe('Quran');
    expect(tags.publisher).toBe('المركز السعودي للتلاوات');
    const surah = 114;
    if (!isSurahNumber(surah)) throw new Error('unreachable');
    expect(fileTags(tags, surah)).toMatchObject({ title: '114 - An-Nas (Mankind) سورة الناس', track: 114, trackTotal: 114 });
  });
});

describe('the recitation', () => {
  it('is complete with a reciter, a producer and a riwayah', () => {
    expect(recitationIssues(recitation)).toEqual([]);
  });

  it('says what is missing or wrong', () => {
    expect(recitationIssues(emptyRecitation)).toEqual(['reciter_missing', 'producer_code_missing']);
    expect(recitationIssues({ ...recitation, producerCode: 'sc', year: '47' })).toEqual(['producer_code_invalid', 'year_invalid']);
    expect(recitationIssues({ ...recitation, wajhs: ['qasr_al_munfasil', 'tawassut_al_munfasil'] })).toEqual(['wajh_conflict']);
  });

  it('choosing a wajh removes the one it excludes', () => {
    expect(toggleWajh(['qasr_al_munfasil'], 'tawassut_al_munfasil')).toEqual(['tawassut_al_munfasil']);
    expect(toggleWajh(['silat_meem_al_jama'], 'qasr_al_munfasil')).toEqual(['qasr_al_munfasil', 'silat_meem_al_jama']);
    expect(toggleWajh(['qasr_al_munfasil'], 'qasr_al_munfasil')).toEqual([]);
  });

  it('turns a typed name into a code', () => {
    expect(toReciterCode(' Yousef  Al-Dosari ')).toBe('yousef-al-dosari');
    expect(toReciterCode("Sa'ad Al-Ghamdi")).toBe('saad-al-ghamdi');
  });
});
