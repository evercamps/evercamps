import React from 'react';

export interface ActiveRegistration {
  registrationUuid: string;
  description: string;
  participantEditUrl?: string | null;
}

/** The order's registrations that are still active, linked to their participant */
export function ActiveRegistrationsList({ registrations }: { registrations: ActiveRegistration[] }) {
  return (
    <ul className="list-disc pl-8">
      {registrations.map((r) => (
        <li key={r.registrationUuid}>
          {r.participantEditUrl ? (
            <a href={r.participantEditUrl} className="text-interactive hover:underline">
              {r.description}
            </a>
          ) : (
            r.description
          )}
        </li>
      ))}
    </ul>
  );
}
