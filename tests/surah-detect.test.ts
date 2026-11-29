import { describe, expect, it } from 'vitest';
import { detectSurah, detectSurahs } from '../src/standard/surah-detect';

const found = (name: string) => {
  const detection = detectSurah(name);
  return detection ? [detection.surah, detection.source] : null;
};

describe('one name', () => {
  it('reads a number of three digits', () => {
    expect(found('002.mp3')).toEqual([2, 'number']);
    expect(found('Dosari_128kbps_002.mp3')).toEqual([2, 'number']);
    expect(found('002_064kbps.mp3')).toEqual([2, 'number']);
    expect(found('BR064_018.mp3')).toEqual([18, 'number']);
  });

  it('reads an Arabic name, whatever its marks and hamzahs', () => {
    expect(found('سورة البقرة.wav')).toEqual([2, 'arabic_name']);
    expect(found('سُورَةُ البَقَرَةِ.wav')).toEqual([2, 'arabic_name']);
    expect(found('آل عمران.mp3')).toEqual([3, 'arabic_name']);
    expect(found('ال عمران.mp3')).toEqual([3, 'arabic_name']);
    expect(found('سورةالكهف.mp3')).toEqual([18, 'arabic_name']);
    expect(found('الأنبياء.mp3')).toEqual([21, 'arabic_name']);
    expect(found('النبأ.mp3')).toEqual([78, 'arabic_name']);
    expect(found('سورة ق.mp3')).toEqual([50, 'arabic_name']);
    expect(found('سورة ص.mp3')).toEqual([38, 'arabic_name']);
    expect(found('الحج.mp3')).toEqual([22, 'arabic_name']);
    expect(found('الحجر.mp3')).toEqual([15, 'arabic_name']);
    expect(found('براءة.mp3')).toEqual([9, 'arabic_name']);
  });

  it('reads an English name in the spellings in use', () => {
    expect(found('Al-Kahf.mp3')).toEqual([18, 'english_name']);
    expect(found('Ya-Seen.mp3')).toEqual([36, 'english_name']);
    expect(found('surah_al_baqarah.mp3')).toEqual([2, 'english_name']);
    expect(found('SurahAlBaqarah.mp3')).toEqual([2, 'english_name']);
    expect(found("Al-Mu'minoon.flac")).toEqual([23, 'english_name']);
    expect(found('the cow.mp3')).toEqual([2, 'english_name']);
    expect(found('Hud.mp3')).toEqual([11, 'english_name']);
  });

  it('reads an English name written another way', () => {
    expect(found('Al-Faatiha.mp3')).toEqual([1, 'english_name']);
    expect(found('Aal-i-Imraan.mp3')).toEqual([3, 'english_name']);
    expect(found('An-Noor.mp3')).toEqual([24, 'english_name']);
    expect(found('As-Saf.mp3')).toEqual([61, 'english_name']);
    expect(found('Al-Lail.mp3')).toEqual([92, 'english_name']);
    expect(found('Ad-Dhuhaa.mp3')).toEqual([93, 'english_name']);
    expect(found('Al-Mujadila.mp3')).toEqual([58, 'english_name']);
  });

  it('marks a name one vowel from a spelling in use as a guess', () => {
    expect(found('Al-Anbya.mp3')).toEqual([21, 'name_guess']);
    // A consonant apart is another word.
    expect(found('Fares.mp3')).toBeNull();
    expect(found('Kareem.mp3')).toBeNull();
  });

  it('marks any other number as a guess', () => {
    expect(found('2.mp3')).toEqual([2, 'number_guess']);
    expect(found('track 18 final.mp3')).toEqual([18, 'number_guess']);
  });

  it('reads the surah field of a name that follows the standard, new or old', () => {
    expect(found('QR_SC1447_ibrahim-dosari_As-Hf_mdd_128kbps_FX_036.mp3')).toEqual([36, 'standard_name']);
    expect(found('QR_SC1447_Ibrahim-Addosari_As-Hf_mdd_BR128_FX_036.mp3')).toEqual([36, 'standard_name']);
  });

  it('gives nothing when the name says nothing', () => {
    expect(found('recording.wav')).toBeNull();
    expect(found('128kbps.mp3')).toBeNull();
    expect(found('999.mp3')).toBeNull();
  });
});

describe('the names of one folder', () => {
  it('does not take the reciter for a surah', () => {
    const names = [
      'محمد المنشاوي - الفاتحة.mp3',
      'محمد المنشاوي - البقرة.mp3',
      'محمد المنشاوي - الناس.mp3',
      'محمد المنشاوي - محمد.mp3',
      'محمد المنشاوي - يوسف.mp3',
    ];
    expect(detectSurahs(names).map((detection) => detection?.surah ?? null)).toEqual([1, 2, 114, 47, 12]);
  });

  it('does not take a shared number for a surah', () => {
    const names = ['Hafs_064_001.mp3', 'Hafs_064_002.mp3', 'Hafs_064_064.mp3', 'Hafs_064_114.mp3'];
    expect(detectSurahs(names).map((detection) => detection?.surah ?? null)).toEqual([1, 2, 64, 114]);
  });

  it('does not take an English reciter name for a surah', () => {
    const names = [
      'Ibrahim Al-Akhdar - Al-Fatihah.mp3',
      'Ibrahim Al-Akhdar - Yusuf.mp3',
      'Ibrahim Al-Akhdar - An-Nas.mp3',
      'Ibrahim Al-Akhdar - Maryam.mp3',
    ];
    expect(detectSurahs(names).map((detection) => detection?.surah)).toEqual([1, 12, 114, 19]);
  });

  it('reads a folder named as the article of Raqim 1 shows one', () => {
    const names = [
      '001 Al-Fatihah الفاتحة.wav',
      '002 Al-Baqarah البقرة.wav',
      "003 Al-'Imran آل عمران.wav",
      "004 An-Nisa' النساء.wav",
      "005 Al-Ma'idah المائدة.wav",
      "006 Al-An'am الأنعام.wav",
      "007 Al-A'raf الأعراف.wav",
      '008 Al-Anfal الأنفال.wav',
      '009 At-Taubah التوبة.wav',
      '010 Yunus يونس.wav',
      '011 Hud هود.wav',
    ];
    expect(detectSurahs(names).map((detection) => [detection?.surah, detection?.source])).toEqual(
      names.map((_, index) => [index + 1, 'number']),
    );
  });

  it('reads all 114 files of a plain numbered folder', () => {
    const names = Array.from({ length: 114 }, (_, index) => `${String(index + 1).padStart(3, '0')}.mp3`);
    expect(detectSurahs(names).map((detection) => detection?.surah)).toEqual(names.map((_, index) => index + 1));
  });
});
