import { Card } from '@components/admin/cms/Card';
import {
  type ActiveRegistration,
  ActiveRegistrationsList
} from '@components/admin/camp/registration/ActiveRegistrationsList';
import React from 'react';

interface Props {
  order: {
    status?: { code?: string } | null;
    paymentStatus?: { code?: string } | null;
    activeRegistrations: ActiveRegistration[];
  };
}

/**
 * Refunding an order leaves its registrations active (GLOSSARY: Refund).
 * After a full refund, until the organiser has cancelled them one by one,
 * this notice says which ones are left. (A cancelled order cancels its
 * registrations itself.)
 */
export default function ActiveRegistrationsNotice({
  order: { status, paymentStatus, activeRegistrations }
}: Props) {
  // `closed`: refunded before #273
  const ended = paymentStatus?.code === 'refunded' || status?.code === 'closed';
  if (!ended || activeRegistrations.length === 0) {
    return null;
  }
  return (
    <Card>
      <Card.Session>
        <div className="border-2 border-warning rounded p-4">
          <p className="font-semibold mb-2">
            This order is refunded, but{' '}
            {activeRegistrations.length === 1
              ? 'one registration is'
              : `${activeRegistrations.length} registrations are`}{' '}
            still active:
          </p>
          <ActiveRegistrationsList registrations={activeRegistrations} />
          <p className="mt-2">Cancel them below if they should no longer hold a seat.</p>
        </div>
      </Card.Session>
    </Card>
  );
}

export const layout = {
  areaId: 'leftSide',
  sortOrder: 5
};

export const query = `
  query Query {
    order(uuid: getContextValue("orderId")) {
      status {
        code
      }
      paymentStatus {
        code
      }
      activeRegistrations {
        registrationUuid
        description
        participantEditUrl
      }
    }
  }
`;
