import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NOW_PLAYING_SETTINGS,
  isNowPlayingMetadataSourceConfigured,
  normalizeNowPlayingSettings
} from '../src/shared/nowPlaying';

describe('DJ software toggle (back-to-back sets)', () => {
  const bridge = { ...DEFAULT_NOW_PLAYING_SETTINGS, enabled: true, metadataSourceEnabled: true };

  it('defaults on, including for settings saved before the toggle existed', () => {
    expect(DEFAULT_NOW_PLAYING_SETTINGS.djSoftwareEnabled).toBe(true);
    expect(normalizeNowPlayingSettings({ enabled: true }).djSoftwareEnabled).toBe(true);
  });

  it('off stops the metadata bridge so the microphone names the song', () => {
    expect(isNowPlayingMetadataSourceConfigured(bridge)).toBe(true);
    expect(isNowPlayingMetadataSourceConfigured({ ...bridge, djSoftwareEnabled: false })).toBe(false);
  });
});
