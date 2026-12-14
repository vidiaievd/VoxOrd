// Native-backed SVG and the Phosphor icon set cannot render under Jest. Every
// icon becomes a plain View that records its props, so tests can assert on them.
jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  // The pronunciation theory pop-up: a view that shows its props, like the SVG stand-in below.
  return { WebView: props => React.createElement(View, props) };
});

jest.mock('react-native-svg', () => {
  const React = require('react');
  const { View } = require('react-native');
  const stub = name => {
    const C = props => React.createElement(View, { ...props, testID: props.testID ?? name });
    C.displayName = name;
    return C;
  };
  return new Proxy(
    { __esModule: true, default: stub('Svg') },
    { get: (t, k) => (k in t ? t[k] : stub(String(k))) },
  );
});

jest.mock('phosphor-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  return new Proxy(
    { __esModule: true },
    {
      get: (t, k) => {
        if (k in t) return t[k];
        const C = props =>
          React.createElement(View, { testID: `icon-${String(k)}`, ...props });
        C.displayName = String(k);
        return C;
      },
    },
  );
});

jest.mock('react-native-linear-gradient', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: props => React.createElement(View, { testID: 'linear-gradient', ...props }),
  };
});

// The phone's languages come from native code. Tests see a Russian phone unless they say
// otherwise (`getLocales.mockReturnValue(...)`).
jest.mock('react-native-localize', () => ({
  getLocales: jest.fn(() => [
    { languageCode: 'ru', countryCode: 'RU', languageTag: 'ru-RU', isRTL: false },
  ]),
  getTimeZone: jest.fn(() => 'Europe/Oslo'),
}));

// The network state is native too. The package's own mock: connected, unless a test mocks it.
jest.mock('@react-native-community/netinfo', () =>
  require('@react-native-community/netinfo/jest/netinfo-mock.js'),
);

// notifee's own jest-mock is ESM; a CommonJS stand-in with its real enums (plan 97, step 16b).
jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  ...jest.requireActual('@notifee/react-native/dist/types/Trigger'),
  ...jest.requireActual('@notifee/react-native/dist/types/NotificationAndroid'),
  default: {
    createChannel: jest.fn(async (channel) => channel.id),
    createTriggerNotification: jest.fn(async (notification) => notification.id),
    cancelTriggerNotification: jest.fn(async () => undefined),
    // Exact alarms not allowed unless a test says so (platform plan 91, OQ-136).
    getNotificationSettings: jest.fn(async () => ({ android: { alarm: 0 } })),
    openAlarmPermissionSettings: jest.fn(async () => undefined),
  },
}));
