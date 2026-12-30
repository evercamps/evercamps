import { participantFieldAnswerLines } from '@components/common/ParticipantFieldInputs';
import PropTypes from 'prop-types';
import React from 'react';

// The registration's current answers to the registration fields, read-only;
// they are edited on the participant page.
function answerLines(registration) {
  const fields = registration.fieldAnswers ?? [];
  return participantFieldAnswerLines(
    fields,
    Object.fromEntries(fields.map((field) => [field.code, field.value]))
  );
}

export function Name({ name, productSku, productUrl, variantLabel, registrations = [] }) {
  return (
    <td>
      <div className="product-column">
        <div>
          <span className="font-semibold">
            <a href={productUrl}>{name}</a>
          </span>
        </div>
        <div className="text-gray-500">
          <span className="font-semibold">SKU: </span>
          <span>{productSku}</span>
        </div>

        {variantLabel && (
          <div className="text-gray-500">
            <span className="font-semibold">Variant: </span>
            <span>{variantLabel}</span>
          </div>
        )}

        {registrations.length > 0 && (
          <div className="mt-3">
            {registrations.map((reg, idx) => (
              <div key={idx} className="mb-2">
                <div className="font-semibold">Participant {idx + 1}:</div>
                <div>
                  <span className="font-semibold">Name: </span>
                  {reg.participant?.editUrl ? (
                    <a
                      href={reg.participant.editUrl}
                      className="hover:underline"
                    >
                      {reg.firstName} {reg.lastName}
                    </a>
                  ) : (
                    <span>
                      {reg.firstName} {reg.lastName}
                    </span>
                  )}
                </div>
                {answerLines(reg).map((line) => (
                  <div key={line.code} className="whitespace-pre-line">
                    <span className="font-semibold">{line.label}: </span>
                    {line.text}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </td>
  );
}

Name.propTypes = {
  name: PropTypes.string.isRequired,
  productSku: PropTypes.string.isRequired,
  productUrl: PropTypes.string.isRequired,
  variantLabel: PropTypes.string
};
