import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { authStore } from '../../store/authStore';

jest.mock('../../i18n', () => ({
  useTranslation: () => ({
    t: (k: string, v?: Record<string, unknown>) => (v ? `${k} ${JSON.stringify(v)}` : k),
    language: 'en',
  }),
}));
jest.mock('../../providers/ThemeProvider', () => {
  const actual = jest.requireActual('../../theme/colors');
  return { useTheme: () => ({ colors: actual.lightColors }) };
});
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});
const mockLoginProps = jest.fn();
jest.mock('./LoginForm', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    LoginForm: (props: Record<string, unknown>) => {
      mockLoginProps(props);
      return <Text>login-form</Text>;
    },
  };
});
jest.mock('./RegisterForm', () => {
  const { Text } = jest.requireActual('react-native');
  return { RegisterForm: () => <Text>register-form</Text> };
});
jest.mock('./VerifyEmailForm', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    VerifyEmailForm: (p: { email: string; justSent: boolean }) => (
      <Text>{`verify-form ${p.email} ${p.justSent}`}</Text>
    ),
  };
});
jest.mock('../../api/auth', () => ({ authService: { restore: jest.fn() } }));

const mockUnsent = jest.fn<number, [string | null]>();
jest.mock('../../hooks/usePendingSync', () => ({
  usePendingSyncOf: (userId: string | null) => mockUnsent(userId),
}));

import { AuthScreen } from './index';

const LEARNER = { id: 'user-1', email: 'student@email.com', roles: ['student'] };

function mount() {
  let r!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    r = ReactTestRenderer.create(<AuthScreen />);
  });
  return r;
}

function render() {
  return JSON.stringify(mount().toJSON());
}

describe('AuthScreen — a session the server ended (OQ-52)', () => {
  beforeEach(() => mockUnsent.mockReset());

  it('says how much is still on the phone and whose account it waits for', () => {
    mockUnsent.mockReturnValue(6);
    authStore.setSignedOut(false, LEARNER);

    const text = render();

    expect(mockUnsent).toHaveBeenCalledWith('user-1');
    expect(text).toContain('auth.sessionEndedTitle');
    expect(text).toContain('auth.sessionEndedUnsent {\\"count\\":6,\\"email\\":\\"student@email.com\\"}');
    expect(text).toContain('login-form');
  });

  it('names no address it does not know', () => {
    mockUnsent.mockReturnValue(2);
    authStore.setSignedOut(false, { ...LEARNER, email: null });

    expect(render()).toContain('auth.sessionEndedUnsentNoEmail {\\"count\\":2}');
  });

  it('only says the session ended when nothing is waiting', () => {
    mockUnsent.mockReturnValue(0);
    authStore.setSignedOut(false, LEARNER);

    const text = render();
    expect(text).toContain('auth.sessionEndedBody');
    expect(text).not.toContain('sessionEndedUnsent');
  });

  it('shows no notice after a sign-out the learner chose', () => {
    mockUnsent.mockReturnValue(0);
    authStore.setSignedOut();

    const text = render();
    expect(text).not.toContain('sessionEnded');
    expect(text).toContain('login-form');
  });
});

describe('AuthScreen — the ways in (plan 97)', () => {
  beforeEach(() => {
    mockUnsent.mockReturnValue(0);
    mockLoginProps.mockReset();
    authStore.setSignedOut();
  });

  const lastLoginProps = () => mockLoginProps.mock.calls.at(-1)![0];

  it('opens the registration form from the sign-in screen', () => {
    const r = mount();
    act(() => lastLoginProps().onCreateAccount());
    expect(JSON.stringify(r.toJSON())).toContain('register-form');
  });

  it('asks for the code when the password was right but the address is not confirmed', () => {
    const r = mount();
    act(() => lastLoginProps().onNeedsVerification('anna@example.no'));
    // No letter went out with the refused sign-in: «send again» is open at once.
    expect(JSON.stringify(r.toJSON())).toContain('verify-form anna@example.no false');
  });
});
