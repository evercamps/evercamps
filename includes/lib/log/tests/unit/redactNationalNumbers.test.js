import winston from 'winston';
import { Writable } from 'node:stream';
import {
  REDACTED,
  redactLogInfo,
  redactNationalNumbers,
  redactText
} from '../../redactNationalNumbers.js';

// Valid checksums: born before 2000 and from 2000
const BEFORE_2000 = '85073003328';
const FROM_2000 = '17010100270';

describe('redactNationalNumbers', () => {
  it('redacts keys containing national_number, top-level and nested', () => {
    const result = redactNationalNumbers({
      national_number: 'x',
      payer_national_number: 'x',
      order: { lines: [{ nationalNumber: 'x', NATIONAL_NUMBER: 'x', name: 'Jan' }] }
    });
    expect(result).toEqual({
      national_number: REDACTED,
      payer_national_number: REDACTED,
      order: { lines: [{ nationalNumber: REDACTED, NATIONAL_NUMBER: REDACTED, name: 'Jan' }] }
    });
  });

  it('leaves other keys alone', () => {
    const value = { order_id: 85073003, phone: '0470123456', name: 'Jan', nested: { a: [1, 'b'] } };
    expect(redactNationalNumbers(value)).toEqual(value);
  });

  it('does not change the original', () => {
    const value = { national_number: BEFORE_2000 };
    redactNationalNumbers(value);
    expect(value.national_number).toBe(BEFORE_2000);
  });

  it('copes with cycles', () => {
    const value = { name: 'a' };
    value.self = value;
    const result = redactNationalNumbers(value);
    expect(result.self).toBe(result);
  });
});

describe('redactText', () => {
  it.each([
    BEFORE_2000,
    FROM_2000,
    '85.07.30-033.28',
    '85 07 30 033 28'
  ])('redacts %s in text', (number) => {
    expect(redactText(`Ticket: Rijksregisternummer ouder: ${number} end`)).toBe(
      `Ticket: Rijksregisternummer ouder: ${REDACTED} end`
    );
  });

  it('keeps 11 digits with a wrong checksum', () => {
    expect(redactText('order 85073003329')).toBe('order 85073003329');
  });

  it('keeps longer and shorter digit runs', () => {
    expect(redactText('id 850730033281 phone 0470123456')).toBe('id 850730033281 phone 0470123456');
  });
});

describe('redactLogInfo', () => {
  it('redacts an Error message and stack, keeping winston symbols', () => {
    const info = Object.assign(new Error(`bad ${BEFORE_2000}`), {
      level: 'error',
      [Symbol.for('level')]: 'error',
      ticket: { payerNationalNumber: BEFORE_2000 }
    });
    redactLogInfo(info);
    expect(info.message).toBe(`bad ${REDACTED}`);
    expect(info.stack).not.toContain(BEFORE_2000);
    expect(info.ticket.payerNationalNumber).toBe(REDACTED);
    expect(info[Symbol.for('level')]).toBe('error');
  });

  it('runs as a winston format', () => {
    let output = '';
    const logger = winston.createLogger({
      format: winston.format.combine(
        winston.format.errors({ stack: true }),
        winston.format(redactLogInfo)(),
        winston.format.json()
      ),
      transports: [
        new winston.transports.Stream({
          stream: new Writable({
            write(chunk, _encoding, callback) {
              output += chunk.toString();
              callback();
            }
          })
        })
      ]
    });
    logger.info(`imported ${FROM_2000}`, { participant: { national_number: FROM_2000 } });
    logger.error(new Error(`failed for 85.07.30-033.28`));
    expect(output).not.toContain(FROM_2000);
    expect(output).not.toContain('85.07.30-033.28');
    expect(output).toContain(REDACTED);
  });
});
