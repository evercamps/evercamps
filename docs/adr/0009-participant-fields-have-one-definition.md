# A participant field has one definition, and core decides where it appears

Participant fields used to be spread out: a definition offered to Camp settings, a generic text input in three forms, one global validation hook, and a copy to a participant column only when one happened to have the same name. Plugins also drew their own inputs, so the national number showed up twice on the admin participant page. Now every participant field (from core, a plugin, or created by the organiser) has exactly one definition: code, label, input type, optional condition, validation, and storage. Core decides where it appears on every screen (product page, cart, admin participant, account) and in which order. Camp settings lists every field with Not asked / Optional / Required.

A field whose input is too specific for core, such as the child's national number, declares that its plugin draws the input. Core then places an empty slot named after the field and draws nothing there itself; the plugin fills the slot. So a complex field keeps all its logic in its plugin, and there is never a second input.

Organiser fields are stored in one JSON column on the participant, keyed by field code; fields from core or plugins may keep a dedicated column (birth date, national number). Every registration keeps a copy of what was entered, and an answer only fills the participant's when that is still empty, so the organiser's edits win.

## Considered Options

- **Plugins draw their own fields wherever they like (old situation).** Rejected: nothing stopped core and a plugin from both drawing the same field.
- **A `national_number` input type in core (plan 0.0.3, option A).** Rejected: Belgian rules belong in the Belgian plugin; a slot per field gives the plugin the same control without core knowing the format.
- **A table with one row per participant per field.** Rejected: there is no need to filter or sort participants on these answers in SQL, and the registration copy is already JSON.
- **A column per field.** Rejected: organisers could not add fields without a migration.

## Consequences

- Checkout fields (asked once per order, about the customer) are not part of this. A plugin adds them through the payment step area and saves them itself; the payer national number is no longer offered as a participant field.
- A definition can say when it is asked, per product or variant: the plugin asks the child's national number only for camps eligible for a fiscal attest, core asks the membership number only when the variant has a member price. Organiser fields have no condition.
- An organiser field's code is fixed when it is created. Its type can't change and it can't be deleted while answers exist; a separate "erase answers" action removes them from participants and registrations first.
- "Required" applies to parents registering, not to the organiser editing a participant.
- Registration fields, such as remarks, work the same way: one definition, the same types, states and rules, asked after the participant fields. They are only created by the organiser, and share the code space of the organiser's participant fields. The current answers are in a JSON column on the registration instead of the participant; the order line keeps its copy of what was entered. The organiser's edits change only the registration's answers. A new registration always starts empty.
- A participant field can't be turned into a registration field, or back. Moving the answers was considered and rejected as too complex: one participant answer doesn't say which registrations it was about. The organiser creates a registration field and sets the participant field to Not asked.
- Fields are the same for every camp; per-product fields would be a condition added to the definition.
- Supersedes the duplicate-field fix in `core/.docs/release-0.0.2/plan-duplicate-checkout-fields.md` and the core field type in `core/.docs/release-0.0.3/plan-national-number-component.md`; the shared national number input and its validation from that plan move into the plugin.
