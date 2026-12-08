import { ParticipantNationalNumber } from '../../../components/ParticipantNationalNumber.js';

// The child's national number in core's participant field slot on the admin
// participant page (#226, ADR-0009): the only national number input there.
// "Required" is not enforced for the organiser.
export default ParticipantNationalNumber;

export const layout = {
  areaId: 'participantField_national_number',
  sortOrder: 10
};
