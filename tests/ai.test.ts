import { describe, expect, it, vi } from 'vitest';
import {
  parsePlanFromText,
  validateExtractedDraft,
} from '../src/shared/quick-parse';
import {
  extractPlanWithAI,
  PLAN_EXTRACTION_MODEL,
  transcribeVoice,
  WHISPER_MODEL,
} from '../src/worker/ai';

const TODAY = '2026-12-22'; // 1405/10/01

describe('parsePlanFromText deterministic Persian/SMS parsing', () => {
  it('converts Rial to Toman when Iranian bank SMS says ریال and leaves تومان unchanged', () => {
    const rial = parsePlanFromText(
      'بانک ملت: مبلغ ۲۵۰,۰۰۰,۰۰۰ ریال بابت قسط وام از حساب شما برداشت شد',
      TODAY
    );
    expect(rial).not.toBeNull();
    expect(rial?.amount).toBe(25_000_000);
    expect(rial?.provider).toBe('bank_loan');
    expect(rial?.plan_type).toBe('installment');

    const rialWords = parsePlanFromText('وام ۲۵ میلیون ریال', TODAY);
    expect(rialWords?.amount).toBe(2_500_000);

    const toman = parsePlanFromText('وام ۲۵ میلیون تومان', TODAY);
    expect(toman?.amount).toBe(25_000_000);
  });

  it('parses میلیون/هزار multipliers, decimals, Persian/Arabic digits and commas', () => {
    const phone = parsePlanFromText('گوشی ۱۲ ماهه ماهی ۳ میلیون از اول آذر', TODAY);
    expect(phone).toMatchObject({
      title: 'گوشی',
      provider: 'store',
      plan_type: 'installment',
      amount: 3_000_000,
      installment_count: 12,
      first_due_date: '2027-11-22',
      interval_months: 1,
    });

    const car = parsePlanFromText('ماشین ۱۲ ماهه ماهی ۲۵۰ هزار', TODAY);
    expect(car?.amount).toBe(250_000);
    expect(car?.provider).toBe('car');

    const decimal = parsePlanFromText('لپ‌تاپ ۶ ماهه ماهی ۲.۵ میلیون', TODAY);
    expect(decimal?.amount).toBe(2_500_000);

    const arabicDigits = parsePlanFromText('قسط بانک ٢٥٠,٠٠٠,٠٠٠ ریال', TODAY);
    expect(arabicDigits?.amount).toBe(25_000_000);
  });

  it('parses Jalali dates, month names, relative cues and default date', () => {
    const fullJalali = parsePlanFromText('وام ۶ ماهه مبلغ ۲ میلیون تومان سررسید ۱۴۰۵/۱۰/۱۵', TODAY);
    expect(fullJalali?.first_due_date).toBe('2027-01-05');

    const monthName = parsePlanFromText('گوشی ۶ ماهه ماهی ۱ میلیون از ۱۵ دی', TODAY);
    expect(monthName?.first_due_date).toBe('2027-01-05');

    const tomorrow = parsePlanFromText('وام ۱۲ ماهه ماهی ۲ میلیون تومان از فردا', TODAY);
    expect(tomorrow?.first_due_date).toBe('2026-12-23');

    const nextMonth = parsePlanFromText('چک ۱ میلیون تومان ماه بعد', TODAY);
    expect(nextMonth?.first_due_date).toBe('2027-01-21');

    const defaulted = parsePlanFromText('وام ۶ ماهه ماهی ۲ میلیون تومان', TODAY);
    expect(defaulted?.first_due_date).toBe(TODAY);
  });

  it('detects 16-digit Sayadi IDs, check plan type, recipient and provider hints', () => {
    const check = parsePlanFromText(
      'چک صیادی ۱۴۰۵/۱۰/۱۵ به مبلغ ۵۰ میلیون تومان شناسه صیادی ۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶ در وجه شرکت الف',
      TODAY
    );
    expect(check).toMatchObject({
      plan_type: 'check',
      installment_count: 1,
      interval_months: 1,
      amount: 50_000_000,
      sayadi_id: '1234567890123456',
      recipient_name: 'شرکت الف',
      first_due_date: '2027-01-05',
    });

    expect(parsePlanFromText('خرید دیجی‌پی ۴ قسط ماهی ۲ میلیون', TODAY)?.provider).toBe('digipay');
    expect(parsePlanFromText('خرید اسنپ‌پی ۴ قسط ماهی ۱ میلیون', TODAY)?.provider).toBe('snapppay');
    expect(parsePlanFromText('وام بانک ۶ قسط ماهی ۳ میلیون', TODAY)?.provider).toBe('bank_loan');
    expect(parsePlanFromText('قسط خودرو ۱۲ ماهه ماهی ۵ میلیون', TODAY)?.provider).toBe('car');
  });

  it('returns null for non-plan text and commands', () => {
    expect(parsePlanFromText('سلام خوبی؟', TODAY)).toBeNull();
    expect(parsePlanFromText('/start', TODAY)).toBeNull();
    expect(parsePlanFromText('', TODAY)).toBeNull();
  });
});

describe('validateExtractedDraft strict validation', () => {
  const base = {
    title: '  چک   صیادی  ',
    plan_type: 'check',
    provider: 'bank_loan',
    amount: 5_000_000,
    installment_count: 3,
    first_due_date: '2027-01-05',
    interval_months: 2,
    sayadi_id: '1234567890123456',
    recipient_name: 'شرکت الف',
  };

  it('sanitizes valid drafts and enforces single-installment rules for checks', () => {
    const valid = validateExtractedDraft(base, TODAY);
    expect(valid).toEqual({
      title: 'چک صیادی',
      plan_type: 'check',
      provider: 'bank_loan',
      amount: 5_000_000,
      installment_count: 1,
      first_due_date: '2027-01-05',
      interval_months: 1,
      sayadi_id: '1234567890123456',
      recipient_name: 'شرکت الف',
    });
  });

  it('rejects invalid dates, non-positive/non-integer amounts and malformed payloads', () => {
    expect(validateExtractedDraft(null, TODAY)).toBeNull();
    expect(validateExtractedDraft([], TODAY)).toBeNull();
    expect(validateExtractedDraft({}, TODAY)).toBeNull();
    expect(validateExtractedDraft({ ...base, title: '' }, TODAY)).toBeNull();
    expect(validateExtractedDraft({ ...base, first_due_date: '2026-02-30' }, TODAY)).toBeNull();
    expect(validateExtractedDraft({ ...base, first_due_date: '1405/10/15' }, TODAY)).toBeNull();
    expect(validateExtractedDraft({ ...base, amount: 0 }, TODAY)).toBeNull();
    expect(validateExtractedDraft({ ...base, amount: -1000 }, TODAY)).toBeNull();
    expect(validateExtractedDraft({ ...base, amount: 1000.5 }, TODAY)).toBeNull();
    expect(validateExtractedDraft({ ...base, amount: 'abc' }, TODAY)).toBeNull();
    expect(
      validateExtractedDraft({ ...base, plan_type: 'installment', installment_count: 121 }, TODAY)
    ).toBeNull();
    expect(
      validateExtractedDraft({ ...base, plan_type: 'installment', interval_months: 13 }, TODAY)
    ).toBeNull();
    expect(validateExtractedDraft({ ...base, plan_type: 'installment', installment_count: 0 }, TODAY)).toBeNull();
    expect(validateExtractedDraft({ ...base, sayadi_id: 1234567890123456 }, TODAY)).toBeNull();
  });

  it('binds strings and coerces unknown enums safely', () => {
    const clean = validateExtractedDraft(
      {
        title: 'ع'.repeat(300),
        plan_type: 'weird',
        provider: 'unknown_bank',
        amount: '2,500,000',
        installment_count: '6',
        first_due_date: '2027-01-05',
        interval_months: '2',
      },
      TODAY
    );
    expect(clean?.title.length).toBe(120);
    expect(clean?.plan_type).toBe('installment');
    expect(clean?.provider).toBe('other');
    expect(clean?.amount).toBe(2_500_000);
    expect(clean?.installment_count).toBe(6);
    expect(clean?.interval_months).toBe(2);
  });
});

describe('transcribeVoice', () => {
  it('returns transcribed text on success', async () => {
    const run = vi.fn().mockResolvedValue({ text: 'سلام، یک قسط دو میلیونی' });
    const result = await transcribeVoice({ run } as any, new Uint8Array([1, 2, 3]));
    expect(result).toBe('سلام، یک قسط دو میلیونی');
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][0]).toBe(WHISPER_MODEL);
    expect(Array.isArray(run.mock.calls[0][1].audio)).toBe(true);
  });

  it('returns null on missing binding, empty audio, errors and timeout', async () => {
    expect(await transcribeVoice(undefined, new Uint8Array([1]))).toBeNull();
    expect(await transcribeVoice({ run: vi.fn() } as any, new Uint8Array())).toBeNull();

    const rejecting = vi.fn().mockRejectedValue(new Error('ai down'));
    expect(await transcribeVoice({ run: rejecting } as any, new Uint8Array([1, 2]))).toBeNull();

    const hanging = vi.fn().mockImplementation(() => new Promise(() => {}));
    expect(await transcribeVoice({ run: hanging } as any, new Uint8Array([1, 2]), 10)).toBeNull();
  });
});

describe('extractPlanWithAI with deterministic fallback', () => {
  const localText = 'وام ۶ ماهه ماهی ۲ میلیون تومان از ۱۵ دی';
  const localExpected = parsePlanFromText(localText, TODAY);

  it('accepts valid JSON from the model (including markdown fences)', async () => {
    const run = vi.fn().mockResolvedValue({
      response:
        '```json\n{"title":"چک صیادی","plan_type":"check","provider":"bank_loan","amount":5000000,"installment_count":1,"first_due_date":"2027-01-05","interval_months":1,"sayadi_id":"1234567890123456","recipient_name":"شرکت الف"}\n```',
    });
    const draft = await extractPlanWithAI({ run } as any, 'متن نامفهوم', TODAY);
    expect(draft).toMatchObject({
      title: 'چک صیادی',
      plan_type: 'check',
      provider: 'bank_loan',
      amount: 5_000_000,
      installment_count: 1,
      first_due_date: '2027-01-05',
      sayadi_id: '1234567890123456',
      recipient_name: 'شرکت الف',
    });
    expect(run.mock.calls[0][0]).toBe(PLAN_EXTRACTION_MODEL);
  });

  it('falls back to local parser on malformed JSON, invalid JSON data and thrown errors', async () => {
    const malformed = vi.fn().mockResolvedValue({ response: 'not json {{{' });
    expect(await extractPlanWithAI({ run: malformed } as any, localText, TODAY)).toEqual(localExpected);

    const zeroAmount = vi.fn().mockResolvedValue({
      response: JSON.stringify({
        title: 'چک',
        plan_type: 'check',
        provider: 'bank_loan',
        amount: 0,
        installment_count: 1,
        first_due_date: '2027-01-05',
        interval_months: 1,
      }),
    });
    expect(await extractPlanWithAI({ run: zeroAmount } as any, localText, TODAY)).toEqual(localExpected);

    const rejecting = vi.fn().mockRejectedValue(new Error('throttled'));
    expect(await extractPlanWithAI({ run: rejecting } as any, localText, TODAY)).toEqual(localExpected);
  });

  it('falls back to local parser on timeout and missing env.AI', async () => {
    const hanging = vi.fn().mockImplementation(() => new Promise(() => {}));
    expect(await extractPlanWithAI({ run: hanging } as any, localText, TODAY, 10)).toEqual(localExpected);

    expect(await extractPlanWithAI(undefined, localText, TODAY)).toEqual(localExpected);
    expect(await extractPlanWithAI({} as any, localText, TODAY)).toEqual(localExpected);
  });
});
