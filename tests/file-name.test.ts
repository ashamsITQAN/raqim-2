import { describe, expect, it } from 'vitest';
import { buildFileName, checkFileName, type FileNameParts, reciterCodeFromName } from '../src/standard/file-name';
import { isSurahNumber, type SurahNumber } from '../src/standard/registry';

function surah(number: number): SurahNumber {
  if (!isSurahNumber(number)) throw new Error(`${number} is not a surah number`);
  return number;
}

// The example of the standard's file name page.
const example: FileNameParts = {
  producerCode: 'SC',
  year: '1447',
  reciterCode: 'ibrahim-dosari',
  riwayah: 'hafs_an_asim',
  wajhs: ['tawassut_al_munfasil'],
  bitrateKbps: 128,
  effects: true,
  surahNumber: surah(1),
  extension: '.mp3',
};
const EXAMPLE = 'QR_SC1447_ibrahim-dosari_As-Hf_mdd_128kbps_FX_001.mp3';
const issueCodes = (name: string) => checkFileName(name).issues.map((issue) => issue.code);

describe('writing a name', () => {
  it("writes the standard's example", () => {
    expect(buildFileName(example)).toBe(EXAMPLE);
  });

  it('writes the riwayah by its full code when asked', () => {
    expect(buildFileName(example, 'full')).toBe('QR_SC1447_ibrahim-dosari_hafs-an-asim_mdd_128kbps_FX_001.mp3');
  });

  it('leaves out the year, the wajh and the effects when there are none', () => {
    expect(buildFileName({ ...example, year: '', wajhs: [], effects: false, surahNumber: surah(114) })).toBe(
      'QR_SC_ibrahim-dosari_As-Hf_128kbps_114.mp3',
    );
  });

  it('joins two wajhs by a hyphen, in the order of the registry', () => {
    const name = buildFileName({ ...example, wajhs: ['silat_meem_al_jama', 'qasr_al_munfasil'] });
    expect(name).toBe('QR_SC1447_ibrahim-dosari_As-Hf_qsr-wmim_128kbps_FX_001.mp3');
  });

  it('writes the bitrate as it is measured, whatever it is', () => {
    expect(buildFileName({ ...example, bitrateKbps: 187, extension: '.M4A' })).toContain('_187kbps_FX_001.m4a');
  });
});

describe('reading a name', () => {
  it("accepts the standard's example and reads every part back", () => {
    const check = checkFileName(EXAMPLE);
    expect(check.issues).toEqual([]);
    expect(check.valid).toBe(true);
    expect(check.corrected).toBeNull();
    expect(check.parts).toEqual(example);
    expect(check.fields.map((field) => field.id)).toEqual([
      'category',
      'producer',
      'reciter',
      'riwayah',
      'wajh',
      'bitrate',
      'effects',
      'surah',
      'extension',
    ]);
  });

  it('accepts the full riwayah code, `effects`, and full wajh codes', () => {
    const check = checkFileName('QR_SC_ibrahim-dosari_hafs-an-asim_qasr-al-munfasil-silat-meem-al-jama_64kbps_effects_002.m4a');
    expect(check.issues).toEqual([]);
    expect(check.parts.riwayah).toBe('hafs_an_asim');
    expect(check.parts.wajhs).toEqual(['qasr_al_munfasil', 'silat_meem_al_jama']);
    expect(check.parts.effects).toBe(true);
  });

  it('builds what it reads, for every riwayah and wajh combination', () => {
    for (const riwayah of ['hafs_an_asim', 'warsh_an_nafi', 'bazzi_an_ibn_kathir', 'idris_an_khalaf_al_ashir']) {
      for (const wajhs of [[], ['qasr_al_munfasil'], ['tawassut_al_munfasil', 'sukun_meem_al_jama'], ['jama']]) {
        for (const form of ['short', 'full'] as const) {
          const parts = { ...example, riwayah, wajhs };
          const check = checkFileName(buildFileName(parts, form));
          expect(check.issues).toEqual([]);
          expect(check.parts).toEqual(parts);
        }
      }
    }
  });

  it('reads a name Raqim 1 wrote and gives it in the new form', () => {
    const check = checkFileName('QR_SC1447_Ibrahim-Addosari_As-Hf_mdd_BR128_FX_001.mp3');
    expect(check.issues.map((issue) => [issue.code, issue.fix])).toEqual([
      ['reciter_old_form', 'ibrahim-dosari'],
      ['bitrate_old_form', '128kbps'],
    ]);
    expect(check.valid).toBe(false);
    expect(check.oldForm).toBe(true);
    expect(check.corrected).toBe(EXAMPLE);
  });

  it('replaces the old code of al-Bazzi', () => {
    const check = checkFileName('QR_TH_maher-muaiqly_Ik-Bz_128kbps_001.mp3');
    expect(check.issues.map((issue) => [issue.code, issue.fix])).toEqual([['riwayah_old_code', 'Ik-Ba']]);
    expect(check.corrected).toBe('QR_TH_maher-muaiqly_Ik-Ba_128kbps_001.mp3');
  });

  it("finds the three mistakes of the old article's example", () => {
    const check = checkFileName('QR_SC1447_ibrahim addosari_As-Hf_mdd_BR128_FX_1.mp3');
    expect(check.issues.map((issue) => issue.code)).toEqual([
      'has_spaces',
      'reciter_not_a_code',
      'bitrate_old_form',
      'surah_not_three_digits',
    ]);
    expect(check.corrected).toBe(EXAMPLE);
  });

  it('warns about a reciter code the registry does not have, without calling the name wrong', () => {
    const check = checkFileName('QR_SC_someone-new_As-Hf_128kbps_001.mp3');
    expect(check.issues).toMatchObject([{ code: 'reciter_not_in_registry', severity: 'warning' }]);
    expect(check.valid).toBe(true);
  });

  it('reports wajhs that are not used together, an unknown one, and a repeated one', () => {
    expect(issueCodes('QR_SC_ibrahim-dosari_As-Hf_qsr-mdd_128kbps_001.mp3')).toEqual(['wajh_conflict']);
    expect(issueCodes('QR_SC_ibrahim-dosari_As-Hf_wmim-smim_128kbps_001.mp3')).toEqual(['wajh_conflict']);
    expect(issueCodes('QR_SC_ibrahim-dosari_As-Hf_fast_128kbps_001.mp3')).toEqual(['wajh_unknown']);
    expect(issueCodes('QR_SC_ibrahim-dosari_As-Hf_qsr-qsr_128kbps_001.mp3')).toEqual(['wajh_repeated']);
  });

  it('reports each field that is wrong or missing', () => {
    expect(issueCodes('XX_SC_ibrahim-dosari_As-Hf_128kbps_001.mp3')).toEqual(['category_not_qr']);
    expect(issueCodes('QR_sc_ibrahim-dosari_As-Hf_128kbps_001.mp3')).toEqual(['producer_invalid']);
    expect(issueCodes('QR_SC47_ibrahim-dosari_As-Hf_128kbps_001.mp3')).toEqual(['year_invalid']);
    expect(issueCodes('QR_SC_ibrahim-dosari_As-Xx_128kbps_001.mp3')).toEqual(['riwayah_unknown']);
    expect(issueCodes('QR_SC_ibrahim-dosari_as-hf_128kbps_001.mp3')).toEqual(['riwayah_letter_case']);
    expect(issueCodes('QR_SC_ibrahim-dosari_As-Hf_001.mp3')).toEqual(['bitrate_missing']);
    expect(issueCodes('QR_SC_ibrahim-dosari_As-Hf_128KBPS_001.mp3')).toEqual(['bitrate_invalid']);
    expect(issueCodes('QR_SC_ibrahim-dosari_As-Hf_128kbps_fx_001.mp3')).toEqual(['effects_letter_case']);
    expect(issueCodes('QR_SC_ibrahim-dosari_As-Hf_128kbps_115.mp3')).toEqual(['surah_out_of_range']);
    expect(issueCodes('QR_SC_ibrahim-dosari_As-Hf_128kbps.mp3')).toEqual(['surah_missing']);
    expect(issueCodes('QR_SC_ibrahim-dosari_As-Hf_128kbps_001_final.mp3')).toEqual(['extra_fields']);
    expect(issueCodes('QR_SC_ibrahim-dosari_As-Hf_128kbps_001')).toEqual(['extension_missing']);
    expect(issueCodes('QR_SC_ibrahim-dosari_As-Hf_128kbps_001.xyz')).toEqual(['extension_unknown']);
  });

  it('marks the wrong field and leaves the others right', () => {
    const check = checkFileName('QR_SC_ibrahim-dosari_As-Xx_128kbps_001.mp3');
    expect(check.fields.filter((field) => !field.ok).map((field) => field.id)).toEqual(['riwayah']);
  });

  it('does not fall over on names that are nothing like the standard', () => {
    for (const name of ['', '001.mp3', 'سورة البقرة.wav', '___', 'QR', 'QR_.mp3', '.mp3']) {
      expect(checkFileName(name).valid).toBe(false);
    }
  });
});

describe('finding a reciter written as a name', () => {
  it('reads the article the way Latin letters write it', () => {
    expect(reciterCodeFromName('Ibrahim-Addosari')).toBe('ibrahim-dosari');
    expect(reciterCodeFromName('Ibrahim Aldosari')).toBe('ibrahim-dosari');
    expect(reciterCodeFromName('Yusof-Addosari')).toBe('yousef-dosari');
    expect(reciterCodeFromName('Maher Al Meaqli')).toBe('maher-muaiqly');
  });

  it('gives nothing when no reciter, or more than one, matches', () => {
    expect(reciterCodeFromName('Nobody-Here')).toBeUndefined();
  });
});
