jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }),
}));

import { webBaseUrl, webPageUrl } from './legal';

describe('webBaseUrl', () => {
  it('finds the web dev server beside the gateway of a development machine', () => {
    expect(webBaseUrl('http://10.0.2.2:80', '')).toBe('http://10.0.2.2:3000');
    expect(webBaseUrl('http://192.168.1.20', '')).toBe('http://192.168.1.20:3000');
  });

  it('takes the API origin anywhere else', () => {
    expect(webBaseUrl('https://voxord.example.no/', '')).toBe('https://voxord.example.no');
    expect(webBaseUrl('http://10.0.2.2:8080', '')).toBe('http://10.0.2.2:8080');
  });

  it('lets a saved address win', () => {
    expect(webBaseUrl('http://10.0.2.2:80', 'https://web.example.no/')).toBe('https://web.example.no');
  });

  it('builds a page in the interface language', () => {
    expect(webPageUrl('uk', '/forgot-password', 'http://h:3000')).toBe('http://h:3000/uk/forgot-password');
  });
});
