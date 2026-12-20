import { offlineBlock } from './offlineAvailability';

describe('offlineBlock', () => {
  it('an exercise the phone cannot judge needs the network, saved or not', () => {
    expect(offlineBlock({ contentType: 'exercise', templateCode: 'read_aloud' }, 'done')).toBe('needsNetwork');
  });

  it('an exercise judged on the phone opens once saved', () => {
    expect(offlineBlock({ contentType: 'exercise', templateCode: 'fill_in_blank' }, 'done')).toBeNull();
    expect(offlineBlock({ contentType: 'exercise', templateCode: 'fill_in_blank' }, 'queued')).toBe('notSaved');
  });

  it('a material the downloader has not fetched is not saved', () => {
    expect(offlineBlock({ contentType: 'lesson', templateCode: null }, 'failed')).toBe('notSaved');
  });

  it('what the downloader does not know of, or an unnamed template, is left to try', () => {
    expect(offlineBlock({ contentType: 'lesson', templateCode: null }, undefined)).toBeNull();
    expect(offlineBlock({ contentType: 'exercise', templateCode: undefined }, undefined)).toBeNull();
  });
});
