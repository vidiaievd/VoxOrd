import { emailLooksValid, normalizeCode, passwordIsStrong, registerProblem } from './registration';

describe('registration rules (plan 97, §3)', () => {
  it('takes the password auth takes, and only that', () => {
    expect(passwordIsStrong('Lang-Norsk-2026')).toBe(true);
    // The web used to let 8 characters through; auth wants 12.
    expect(passwordIsStrong('Norsk-26a')).toBe(false);
    expect(passwordIsStrong('nouppercase-2026')).toBe(false);
    expect(passwordIsStrong('NOLOWERCASE-2026')).toBe(false);
    expect(passwordIsStrong('No-Digits-Here!')).toBe(false);
    expect(passwordIsStrong('NoSymbols2026ab')).toBe(false);
    expect(passwordIsStrong(`Aa1!${'x'.repeat(125)}`)).toBe(false);
  });

  it('checks the address loosely', () => {
    expect(emailLooksValid(' anna@example.no ')).toBe(true);
    expect(emailLooksValid('anna@example')).toBe(false);
    expect(emailLooksValid('anna example.no')).toBe(false);
  });

  it('names the first field that stops the form', () => {
    const ok = { email: 'anna@example.no', password: 'Lang-Norsk-2026', acceptedTerms: true, ageConfirmed: true };
    expect(registerProblem(ok)).toBeNull();
    expect(registerProblem({ ...ok, email: 'x', password: 'x' })).toBe('emailInvalid');
    expect(registerProblem({ ...ok, password: 'x' })).toBe('passwordWeak');
    expect(registerProblem({ ...ok, acceptedTerms: false, ageConfirmed: false })).toBe('termsRequired');
    expect(registerProblem({ ...ok, ageConfirmed: false })).toBe('ageRequired');
  });

  it('keeps six digits of whatever was pasted', () => {
    expect(normalizeCode('Code: 123 456')).toBe('123456');
    expect(normalizeCode('1234567')).toBe('123456');
  });
});
