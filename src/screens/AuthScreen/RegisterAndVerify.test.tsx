import React from 'react';
import { Linking } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';

jest.mock('../../i18n', () => ({
  useTranslation: () => ({
    t: (k: string, v?: Record<string, unknown>) => (v ? `${k} ${JSON.stringify(v)}` : k),
    language: 'ru',
  }),
}));
jest.mock('../../providers/ThemeProvider', () => {
  const actual = jest.requireActual('../../theme/colors');
  return { useTheme: () => ({ colors: actual.lightColors }) };
});
jest.mock('../../components/ui', () => ({ Icon: () => null }));
jest.mock('../../store/apiSettingsStore', () => ({
  apiSettingsStore: { get: (k: string) => (k === 'baseUrl' ? 'http://10.0.2.2:80' : '') },
}));

const mockRegister = jest.fn();
const mockVerify = jest.fn();
const mockResend = jest.fn();
jest.mock('../../api/auth', () => {
  class VerifyCodeError extends Error {
    refusal: unknown;
    constructor(mockRefusal: unknown) {
      super('VERIFY');
      this.refusal = mockRefusal;
    }
  }
  return {
    authService: {
      register: (...a: unknown[]) => mockRegister(...a),
      verifyEmailCode: (...a: unknown[]) => mockVerify(...a),
      resendVerification: (...a: unknown[]) => mockResend(...a),
    },
    VerifyCodeError,
  };
});

import { RegisterForm, splitAround } from './RegisterForm';
import { VerifyEmailForm } from './VerifyEmailForm';
import { VerifyCodeError } from '../../api/auth';
import { ApiError } from '../../api/client';

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

function mount(node: React.ReactElement) {
  let r!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    r = ReactTestRenderer.create(node);
  });
  mounted.push(r);
  return r;
}

// The code screen's countdown runs on; a renderer left mounted ticks into the next test.
afterEach(() => {
  act(() => {
    mounted.splice(0).forEach((r) => r.unmount());
  });
});

/** The element carrying `testID` that takes `prop` (a touchable renders its testID twice). */
const byId = (r: ReactTestRenderer.ReactTestRenderer, id: string, prop = 'onPress') =>
  r.root.findAll((n) => n.props.testID === id && typeof n.props[prop] === 'function')[0]!;
const text = (r: ReactTestRenderer.ReactTestRenderer) => JSON.stringify(r.toJSON());

async function press(r: ReactTestRenderer.ReactTestRenderer, id: string) {
  await act(async () => {
    byId(r, id).props.onPress();
  });
}

function fill(r: ReactTestRenderer.ReactTestRenderer, id: string, value: string) {
  act(() => {
    byId(r, id, 'onChangeText').props.onChangeText(value);
  });
}

describe('RegisterForm (plan 97, step 14)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('sends nothing until every rule is met, naming the first one broken', async () => {
    const r = mount(<RegisterForm onRegistered={jest.fn()} onSignIn={jest.fn()} />);
    fill(r, 'register-email', 'anna@example.no');
    fill(r, 'register-password', 'Norsk-26a'); // 9 characters: auth wants 12

    await press(r, 'register-submit');
    expect(text(r)).toContain('auth.register.problem.passwordWeak');

    fill(r, 'register-password', 'Lang-Norsk-2026');
    await press(r, 'register-terms');
    await press(r, 'register-submit');
    expect(text(r)).toContain('auth.register.problem.ageRequired');
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('registers in the interface language and asks for the code next', async () => {
    mockRegister.mockResolvedValue(undefined);
    const onRegistered = jest.fn();
    const r = mount(<RegisterForm onRegistered={onRegistered} onSignIn={jest.fn()} />);
    fill(r, 'register-email', ' anna@example.no ');
    fill(r, 'register-password', 'Lang-Norsk-2026');
    await press(r, 'register-terms');
    await press(r, 'register-age');

    await press(r, 'register-submit');

    expect(mockRegister).toHaveBeenCalledWith({ email: 'anna@example.no', password: 'Lang-Norsk-2026', locale: 'ru' });
    expect(onRegistered).toHaveBeenCalledWith('anna@example.no');
  });

  it('says so when the address has an account already', async () => {
    mockRegister.mockRejectedValue(new ApiError({ message: 'x', status: 409, code: 'USER_ALREADY_EXISTS' }));
    const r = mount(<RegisterForm onRegistered={jest.fn()} onSignIn={jest.fn()} />);
    fill(r, 'register-email', 'anna@example.no');
    fill(r, 'register-password', 'Lang-Norsk-2026');
    await press(r, 'register-terms');
    await press(r, 'register-age');

    await press(r, 'register-submit');

    expect(text(r)).toContain('auth.register.problem.emailTaken');
  });

  it('opens the terms on the website in the interface language', () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const r = mount(<RegisterForm onRegistered={jest.fn()} onSignIn={jest.fn()} />);
    const links = r.root.findAll((n) => n.props.accessibilityRole === 'link' && typeof n.props.onPress === 'function');
    act(() => {
      links[0]!.props.onPress();
    });
    expect(open).toHaveBeenCalledWith('http://10.0.2.2:3000/ru/terms');
  });

  it('splits the consent sentence around its links', () => {
    expect(splitAround('Принимаю {terms} и {privacy}.')).toEqual(['Принимаю ', ' и ', '.']);
    expect(splitAround('no links')).toEqual(['no links', '', '']);
  });
});

describe('VerifyEmailForm (plan 97, step 15)', () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => jest.useRealTimers());

  const props = { email: 'anna@example.no', onChangeEmail: jest.fn(), onSignIn: jest.fn() };

  it('sends the code once the sixth digit is in', async () => {
    mockVerify.mockResolvedValue(undefined);
    const r = mount(<VerifyEmailForm {...props} justSent />);

    await act(async () => {
      byId(r, 'verify-code', 'onChangeText').props.onChangeText('Code: 123 456');
    });

    expect(mockVerify).toHaveBeenCalledWith('anna@example.no', '123456');
  });

  it('says how many tries are left after a wrong code', async () => {
    mockVerify.mockRejectedValue(new VerifyCodeError({ kind: 'invalid', attemptsLeft: 2 }));
    const r = mount(<VerifyEmailForm {...props} justSent />);

    await act(async () => {
      byId(r, 'verify-code', 'onChangeText').props.onChangeText('000000');
    });

    expect(text(r)).toContain('auth.verify.invalid {\\"count\\":2}');
  });

  it('sends the learner to the password when the address is confirmed already', async () => {
    mockVerify.mockRejectedValue(new VerifyCodeError({ kind: 'signIn' }));
    const onSignIn = jest.fn();
    const r = mount(<VerifyEmailForm {...props} onSignIn={onSignIn} justSent />);

    await act(async () => {
      byId(r, 'verify-code', 'onChangeText').props.onChangeText('123456');
    });

    expect(onSignIn).toHaveBeenCalledWith(true);
  });

  it('waits out the minute after a letter before sending another', async () => {
    mockResend.mockResolvedValue(undefined);
    jest.useFakeTimers();
    const r = mount(<VerifyEmailForm {...props} justSent />);
    expect(text(r)).toContain('auth.verify.resendIn {\\"seconds\\":60}');

    await press(r, 'verify-resend');
    expect(mockResend).not.toHaveBeenCalled();

    for (let i = 0; i < 60; i++) {
      act(() => {
        jest.advanceTimersByTime(1000);
      });
    }
    await press(r, 'verify-resend');
    expect(mockResend).toHaveBeenCalledWith('anna@example.no');
    expect(text(r)).toContain('auth.verify.resent');
  });

  it('lets a learner sent here by a refused sign-in ask for a letter at once', async () => {
    mockResend.mockResolvedValue(undefined);
    const r = mount(<VerifyEmailForm {...props} justSent={false} />);
    expect(text(r)).toContain('auth.signIn.notVerified');

    await press(r, 'verify-resend');
    expect(mockResend).toHaveBeenCalled();
  });
});
