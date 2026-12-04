import type { SettingRow } from '../../../../../modules/setting/types/index.js';
import { MEMBER_PRICES_SETTING, isSwitchOn } from '../../../services/memberPricesSetting.js';

export default {
  Setting: {
    memberPricesEnabled: (setting: SettingRow[]) =>
      isSwitchOn(setting.find((s) => s.name === MEMBER_PRICES_SETTING)?.value)
  }
};
