import { describe, expect, it } from 'vitest';
import { suggestReciters } from '../src/standard/reciter-detect';

const codes = (names: string[], folder: string | null = null) => suggestReciters(names, folder).map((reciter) => reciter.code);
const numbered = (prefix: string) => [1, 2, 3, 4, 5].map((number) => `${prefix}${String(number).padStart(3, '0')}.mp3`);

describe('the reciters a folder points at', () => {
  it('reads a whole name from the file names', () => {
    expect(codes(numbered('Ibrahim Addosari - '))).toEqual(['ibrahim-dosari']);
    expect(codes(numbered('ibrahim_al-dosari_128kbps_'))).toEqual(['ibrahim-dosari']);
    expect(codes(numbered('إبراهيم الدوسري - '))).toEqual(['ibrahim-dosari']);
  });

  it('reads it from the name of the folder', () => {
    expect(codes(numbered(''), 'Ibrahim Aldosari 1447')).toEqual(['ibrahim-dosari']);
    expect(codes(numbered(''), 'يوسف بن سعيد الدوسري')).toEqual(['yousef-dosari']);
  });

  it('offers the reciters who share a family name', () => {
    const offered = codes(numbered('Dosari_128kbps_'));
    expect(offered).toContain('ibrahim-dosari');
    expect(offered).toContain('yousef-dosari');
    expect(offered.length).toBeLessThanOrEqual(4);
  });

  it('does not take a surah for a reciter', () => {
    expect(codes(['Ibrahim.mp3', 'Yusuf.mp3', 'Muhammad.mp3', 'Luqman.mp3'])).toEqual([]);
    expect(codes(['001.mp3', '002.mp3', '003.mp3'])).toEqual([]);
    expect(codes(['سورة البقرة.wav', 'سورة يوسف.wav', 'سورة إبراهيم.wav'])).toEqual([]);
  });

  it('says nothing when the names say nothing', () => {
    expect(codes(numbered('recording '), 'New folder')).toEqual([]);
  });
});
