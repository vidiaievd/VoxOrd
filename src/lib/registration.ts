/*
 * The registration form's rules on the phone (plan 97, §3) — the ones auth answers 422 with
 * (`RegisterUserCommandValidator`), so the form never sends what the server refuses.
 */

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export type RegisterProblem = 'emailInvalid' | 'passwordWeak' | 'termsRequired' | 'ageRequired';

export function emailLooksValid(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/** Auth's password rule: 12–128 characters, upper- and lowercase letters, a digit, a symbol. */
export function passwordIsStrong(password: string): boolean {
  return (
    password.length >= PASSWORD_MIN_LENGTH &&
    password.length <= PASSWORD_MAX_LENGTH &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[^A-Za-z0-9]/.test(password)
  );
}

/** The first thing that keeps the form from going out, in the order the fields stand. */
export function registerProblem(input: {
  email: string;
  password: string;
  acceptedTerms: boolean;
  ageConfirmed: boolean;
}): RegisterProblem | null {
  if (!emailLooksValid(input.email)) return 'emailInvalid';
  if (!passwordIsStrong(input.password)) return 'passwordWeak';
  if (!input.acceptedTerms) return 'termsRequired';
  if (!input.ageConfirmed) return 'ageRequired';
  return null;
}

/** Seconds between two verification letters — auth sends nothing sooner (plan 97, §3). */
export const RESEND_PAUSE_SECONDS = 60;

/** Only digits, at most six — what a pasted «123 456» or «Code: 123456» leaves. */
export function normalizeCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 6);
}
