// Author: yunnuo <ymz@ebox.vip>
import { describe, expect, it } from 'vitest';
import { validate, type SchemaName } from './validate';
import { constraintsToZod, zodFieldErrors } from './zod-schema';

/** First message per field from the SDK validate() — the source of truth this adapter mirrors. */
function contractErrors(name: SchemaName, value: unknown): Record<string, string> {
  return validate(name, value);
}

function zodErrors(name: SchemaName, value: unknown): Record<string, string> {
  const result = constraintsToZod(name).safeParse(value);
  return result.success ? {} : zodFieldErrors(result.error);
}

function expectParity(name: SchemaName, value: unknown) {
  const expected = contractErrors(name, value);
  const actual = zodErrors(name, value);
  for (const [field, message] of Object.entries(expected)) {
    if (message === '输入层级过深') continue; // depth guard is a validate()-only safeguard
    expect(actual[field], `${name}.${field}`).toBe(message);
  }
}

describe('constraintsToZod parity with contract validate()', () => {
  it('accepts valid login input', () => {
    const value = { username: 'yunnuo', password: 'secret-password', captcha_id: '', captcha_answer: '' };
    expect(zodErrors('LoginInput', value)).toEqual({});
    expectParity('LoginInput', value);
  });

  it('reports missing required fields', () => {
    expectParity('LoginInput', {});
    expect(zodErrors('LoginInput', {}).username).toBe('此项为必填');
  });

  it('reports wrong value types', () => {
    expectParity('LoginInput', { username: 42, password: true, captcha_id: 1, captcha_answer: [] });
    expect(zodErrors('LoginInput', { username: 42, password: true, captcha_id: 1, captcha_answer: [] }).username).toBe('应为文本');
  });

  it('counts string length in Unicode code points', () => {
    // '😀' is one code point but two UTF-16 units; a title of three emoji stays within minLength 1 / maxLength 120.
    const value = { title: '😀😀😀', body: 'ok', status: 'open', attachment_ids: [] };
    expectParity('NoteInput', value);
    expect(zodErrors('NoteInput', value)).toEqual({});
  });

  it('rejects unknown fields on strict objects, keyed per field', () => {
    const value = { username: 'a', password: 'b', captcha_id: '', captcha_answer: '', extra: 1 };
    expectParity('LoginInput', value);
    expect(zodErrors('LoginInput', value).extra).toBe('未定义的字段');
  });

  it('maps nested paths to contract-style keys', () => {
    const result = constraintsToZod('LoginInput').safeParse({ username: { deep: 1 }, password: 'x', captcha_id: '', captcha_answer: '' });
    expect(result.success).toBe(false);
    expect(Object.keys(zodFieldErrors(result.error!))).toContain('username');
  });

  it('validates email format through the contract schema', () => {
    const value = { username: 'someone', email: 'not-an-email', password: 'longenough12', captcha_id: '', captcha_answer: '' };
    expectParity('RegisterInput', value);
    expect(zodErrors('RegisterInput', value).email).toBe('请输入有效邮箱');
  });

  it('allows optional fields to be absent but validates them when present', () => {
    // UserCreate.phone is optional: absent passes, a present-but-invalid value still fails.
    expect(zodErrors('UserCreate', { username: 'someone', email: 'someone@example.test', password: 'longenough12', role: 'user' })).toEqual({});
    expectParity('UserCreate', { username: 'someone', email: 'someone@example.test', password: 'longenough12', role: 'user' });
    expectParity('UserCreate', { username: 'someone', email: 'someone@example.test', password: 'longenough12', role: 'user', phone: 'not-a-phone' });
    expect(zodErrors('UserCreate', { username: 'someone', email: 'someone@example.test', password: 'longenough12', role: 'user', phone: 'not-a-phone' }).phone).toBe('格式不正确');
  });

  it('validates fixed numeric token lifetimes without coercing dropdown values', () => {
    for (const value of [0, 1, 7, 30, 90]) expect(zodErrors('PersonalTokenRenewInput', { expires_in_days: value })).toEqual({});
    for (const value of [2, 365, -1, '30', null]) expectParity('PersonalTokenRenewInput', { expires_in_days: value });
  });

  it('caches schemas per name', () => {
    expect(constraintsToZod('LoginInput')).toBe(constraintsToZod('LoginInput'));
  });
});

describe('integer and array constraints (issue #159 regression)', () => {
  const validDatabase = { driver: 'postgres', dsn: 'postgres://localhost/app' };
  const validUser = { username: 'someone', email: 'someone@example.test', password: 'longenough12' };

  it('accepts integers within bounds and rejects decimals', () => {
    expect(zodErrors('DatabaseInput', { ...validDatabase, port: 5432 })).toEqual({});
    expectParity('DatabaseInput', { ...validDatabase, port: 1.5 });
    expect(zodErrors('DatabaseInput', { ...validDatabase, port: 1.5 }).port).toBe('应为整数');
  });

  it('enforces integer minimum and maximum bounds', () => {
    expectParity('DatabaseInput', { ...validDatabase, port: 0 });
    expect(zodErrors('DatabaseInput', { ...validDatabase, port: 0 }).port).toBe('数值低于最小值');
    expectParity('DatabaseInput', { ...validDatabase, port: 65536 });
    expect(zodErrors('DatabaseInput', { ...validDatabase, port: 65536 }).port).toBe('数值超过最大值');
  });

  it('rejects integers beyond the safe range', () => {
    // UserUpdate.version has minimum 1 but no maximum, so the safe-integer gate is what fires.
    const value = { status: 'active', version: 2 ** 53 };
    expectParity('UserUpdate', value);
    expect(zodErrors('UserUpdate', value).version).toBe('应为整数');
  });

  it('accepts arrays within item bounds and rejects lists below minItems', () => {
    expect(zodErrors('UserCreate', { ...validUser, role_ids: ['admin', 'dev'] })).toEqual({});
    expectParity('UserCreate', { ...validUser, role_ids: [] });
    expect(zodErrors('UserCreate', { ...validUser, role_ids: [] }).role_ids).toBe('列表项目不足');
  });

  it('rejects lists longer than maxItems', () => {
    const value = { ...validUser, role_ids: Array.from({ length: 65 }, (_, index) => `role-${index}`) };
    expectParity('UserCreate', value);
    expect(zodErrors('UserCreate', value).role_ids).toBe('列表项目过多');
  });

  it('rejects lists violating uniqueItems', () => {
    const value = { ...validUser, role_ids: ['admin', 'admin'] };
    expectParity('UserCreate', value);
    expect(zodErrors('UserCreate', value).role_ids).toBe('列表项目不能重复');
  });
});
