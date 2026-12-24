import {
  BadRequestException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { ParsePdfPipe } from './parse-pdf.pipe.js';
import { uploadSchema } from './upload.schema.js';

describe('ParsePdfPipe', () => {
  const pipe = new ParsePdfPipe();
  const file = (content: string) => ({ buffer: Buffer.from(content) });

  it('returns the content of a PDF', () => {
    expect(pipe.transform(file('%PDF-1.7 ...')).toString()).toBe(
      '%PDF-1.7 ...',
    );
  });

  it('no file: 400', () => {
    expect(() => pipe.transform(undefined)).toThrow(BadRequestException);
  });

  it.each(['', '%PD', 'hello', ' %PDF-1.7'])('not a PDF: 415 (%j)', (text) => {
    expect(() => pipe.transform(file(text))).toThrow(
      UnsupportedMediaTypeException,
    );
  });
});

describe('uploadSchema', () => {
  beforeEach(() => {
    // 01:00 on the 24th in Dhaka, still the 23rd in UTC.
    vi.useFakeTimers({ now: new Date('2026-12-23T19:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('accepts today in Dhaka', () => {
    expect(uploadSchema.safeParse({ sampleDate: '2026-12-24' }).success).toBe(
      true,
    );
  });

  it.each([undefined, '', '2026-12', '2026-02-30', '24/12/2026', '2026-12-25'])(
    'refuses %j',
    (sampleDate) => {
      expect(uploadSchema.safeParse({ sampleDate }).success).toBe(false);
    },
  );
});
