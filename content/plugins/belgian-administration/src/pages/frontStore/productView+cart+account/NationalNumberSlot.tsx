import { ParticipantNationalNumber } from '../../../components/ParticipantNationalNumber.js';

// The child's national number in core's participant field slot (#226,
// ADR-0009) on the product page, cart edit and account page. Core places
// the slot only where the field is asked (Camp settings, and for a camp
// eligible for a fiscal attest).
export default ParticipantNationalNumber;

export const layout = {
  areaId: 'participantField_national_number',
  sortOrder: 10
};
