import { describe, expect, it } from '@jest/globals';
import { formatDateText, maskDateText, parseDateText } from '../../../../lib/util/dateText.js';

// Dates typed as DD-MM-YYYY on participant fields (stored as YYYY-MM-DD).

describe('parseDateText', () => {
  it('reads DD-MM-YYYY with -, / or . and short day or month', () => {
    expect(parseDateText('14-03-2014')).toBe('2014-03-14');
    expect(parseDateText('14/03/2014')).toBe('2014-03-14');
    expect(parseDateText('1.3.2014')).toBe('2014-03-01');
  });

  it('reads YYYY-MM-DD', () => {
    expect(parseDateText('2014-03-14')).toBe('2014-03-14');
  });

  it('rejects dates that do not exist and unlikely years', () => {
    expect(parseDateText('30-02-2014')).toBeNull();
    expect(parseDateText('14-13-2014')).toBeNull();
    expect(parseDateText('14-03-0014')).toBeNull();
    expect(parseDateText('14-03-14')).toBeNull();
    expect(parseDateText('')).toBeNull();
  });
});

describe('formatDateText', () => {
  it('shows a stored date day first and leaves other text alone', () => {
    expect(formatDateText('2014-03-14')).toBe('14-03-2014');
    expect(formatDateText('14-03')).toBe('14-03');
    expect(formatDateText('')).toBe('');
  });
});

describe('maskDateText', () => {
  it('inserts dashes while typing digits', () => {
    expect(maskDateText('1')).toBe('1');
    expect(maskDateText('14')).toBe('14');
    expect(maskDateText('140')).toBe('14-0');
    expect(maskDateText('14032014')).toBe('14-03-2014');
    expect(maskDateText('140320149')).toBe('14-03-2014');
  });

  it('keeps a typed dash and lets backspace remove it', () => {
    expect(maskDateText('14-')).toBe('14-');
    expect(maskDateText('14-03-')).toBe('14-03-');
    expect(maskDateText('14-03')).toBe('14-03');
  });

  it('pads a one-digit day or month followed by a separator', () => {
    expect(maskDateText('1/')).toBe('01-');
    expect(maskDateText('1/3/2014')).toBe('01-03-2014');
  });

  it('turns a pasted YYYY-MM-DD around', () => {
    expect(maskDateText('2014-03-14')).toBe('14-03-2014');
  });
});
