import { beforeEach, describe, expect, it, jest } from '@jest/globals';

// The Camp settings switch for member prices (#210): off by default. (That a
// membership number is not kept while it's off: participantFields.test.ts.)

const settings: Record<string, unknown> = {};
jest.unstable_mockModule('../../../setting/services/setting.js', () => ({
  getSetting: async (name: string, defaultValue: unknown) =>
    name in settings ? settings[name] : defaultValue,
  refreshSetting: async () => {}
}));

const { isSwitchOn, memberPricesEnabled } = await import('../../services/memberPricesSetting.js');

beforeEach(() => {
  for (const key of Object.keys(settings)) {
    delete settings[key];
  }
});

describe('isSwitchOn', () => {
  it('is on for 1, "1", true and "true"', () => {
    expect(isSwitchOn(1)).toBe(true);
    expect(isSwitchOn('1')).toBe(true);
    expect(isSwitchOn(true)).toBe(true);
    expect(isSwitchOn('true')).toBe(true);
  });

  it('is off for anything else', () => {
    expect(isSwitchOn(0)).toBe(false);
    expect(isSwitchOn('0')).toBe(false);
    expect(isSwitchOn(false)).toBe(false);
    expect(isSwitchOn(null)).toBe(false);
    expect(isSwitchOn(undefined)).toBe(false);
  });
});

describe('memberPricesEnabled', () => {
  it('is off when the setting was never saved', async () => {
    expect(await memberPricesEnabled()).toBe(false);
  });

  it('follows the saved setting', async () => {
    settings.memberPricesEnabled = '1';
    expect(await memberPricesEnabled()).toBe(true);
    settings.memberPricesEnabled = '0';
    expect(await memberPricesEnabled()).toBe(false);
  });
});
