import { describe, expect, it, jest } from '@jest/globals';

// Storage reads the field definitions through fieldService, which needs the
// database; answersToReplace doesn't.
jest.unstable_mockModule('../../services/participantFields/fieldService.js', () => ({
  getParticipantFieldDefinitions: jest.fn()
}));
const { answersToReplace } = await import('../../services/participantFields/storage.js');

// #244, ADR-0014: a registration for one of the customer's own participants
// replaces its answers to the fields asked for that camp.
describe('answersToReplace', () => {
  it('replaces every asked field, clearing one left empty', () => {
    expect(
      answersToReplace({ allergies: 'Nuts', can_swim: '  ' }, ['allergies', 'can_swim', 'birth_date'])
    ).toEqual({ allergies: 'Nuts', can_swim: null, birth_date: null });
  });

  it('leaves out answers to fields that were not asked', () => {
    expect(answersToReplace({ allergies: 'Nuts', membership_number: 'WWSV-1' }, ['allergies'])).toEqual({
      allergies: 'Nuts'
    });
  });

  it('replaces nothing when nothing was asked', () => {
    expect(answersToReplace({ allergies: 'Nuts' }, [])).toEqual({});
  });
});
