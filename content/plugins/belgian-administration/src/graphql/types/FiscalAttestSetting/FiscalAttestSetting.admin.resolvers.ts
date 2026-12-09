import { buildUrl } from '../../../core.js';
import { FISCAL_DATA_SETTING } from '../../../lib/fiscalData.js';
import { UUID_PLACEHOLDER } from '../../../lib/urlPlaceholder.js';
import { AUDIT_ACTIONS, fiscalDataAccess, listAuditLog } from '../../../services/fiscalAuditLog.js';
import {
  AUTHORITY_TYPES,
  getFiscalAttestSettings
} from '../../../services/fiscalAttest/settings.js';

export default {
  Query: {
    fiscalDataAccess: (_root: unknown, _args: unknown, { user }: { user?: { uuid?: string } }) =>
      fiscalDataAccess(user?.uuid),
    fiscalDataSettingName: () => FISCAL_DATA_SETTING,
    fiscalAuditLog: async (
      _root: unknown,
      args: { action?: string | null; year?: number | null; page?: number | null },
      { user }: { user?: { uuid?: string } }
    ) => {
      if (!(await fiscalDataAccess(user?.uuid)).hasFiscalData) {
        return null;
      }
      return {
        ...(await listAuditLog(args)),
        action: args.action && args.action in AUDIT_ACTIONS ? args.action : null,
        year: args.year ?? null,
        actions: Object.entries(AUDIT_ACTIONS).map(([value, label]) => ({ value, label }))
      };
    },
    fiscalAttestSettings: async () => {
      const settings = await getFiscalAttestSettings();
      return {
        ...settings,
        authorityTypes: Object.entries(AUTHORITY_TYPES).map(([value, label]) => ({ value, label }))
      };
    },
    fiscalAttestBelcotaxApis: () => ({
      overviewApi: buildUrl('fiscalAttestOverview'),
      exportApi: buildUrl('exportFiscalAttestBatch'),
      discardApi: buildUrl('discardFiscalAttests'),
      // GET = preview, POST = create
      correctionsApi: buildUrl('previewFiscalAttestCorrections'),
      pdfApi: buildUrl('downloadFiscalAttestPdf'),
      batchXmlApi: buildUrl('downloadFiscalAttestBatch', { uuid: UUID_PLACEHOLDER }),
      batchStatusApi: buildUrl('updateFiscalAttestBatch', { uuid: UUID_PLACEHOLDER })
    })
  }
};
