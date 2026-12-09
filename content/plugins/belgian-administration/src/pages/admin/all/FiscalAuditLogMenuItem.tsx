import { NavigationItem } from '@components/admin/cms/NavigationItem';
import ClipboardListIcon from '@heroicons/react/solid/esm/ClipboardListIcon';
import React from 'react';

interface Props {
  fiscalAuditLogUrl: string;
  fiscalDataAccess: { hasFiscalData: boolean };
}

// "Audit log" next to "Fiscal attests" in the Camp group, only for admin
// users with Fiscal data (#250).
export default function FiscalAuditLogMenuItem({ fiscalAuditLogUrl, fiscalDataAccess }: Props) {
  if (!fiscalDataAccess?.hasFiscalData) {
    return null;
  }
  return <NavigationItem Icon={ClipboardListIcon} url={fiscalAuditLogUrl} title="Audit log" />;
}

export const layout = {
  areaId: 'campMenuGroup',
  sortOrder: 31
};

export const query = `
  query Query {
    fiscalAuditLogUrl: url(routeId: "fiscalAuditLog")
    fiscalDataAccess {
      hasFiscalData
    }
  }
`;
