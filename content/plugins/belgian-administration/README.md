# Belgian Administration

Belgium-specific administration for EverCamps (formerly the `national-number-field`
plugin, renamed because it now holds more than the national number):

- **National number** - a validated Belgian national number field (known in Dutch as
  "rijksregisternummer", in French as "numéro de registre national") on the admin
  participant form, with a checkbox to skip it for non-Belgian participants. Details below.
- **Fiscal attests (281.86) and Belcotax** - in progress, see `core/.docs/fiscal-attests.md`
  and `core/.docs/plan-variant-import.md` (stages 6-9). Done so far:
  - settings page `/admin/fiscal-attests/settings` (Settings > Fiscal attests): organiser
    and company number (KBO, mod-97 checked), recognising body (municipality by default),
    signatory, Belcotax sender contact, maximum deductible amount per day per year;
  - migration `Version-1.1.0`: `customer.national_number`,
    `order_item_registration.payer_national_number` (filled from the WooCommerce import's
    `extra_data`);
  - migration `Version-1.2.0`: tables `fiscal_attest`, `fiscal_attest_batch`,
    `fiscal_attest_amount_override`, `fiscal_attest_payer`;
  - migration `Version-1.3.0`: column **`product.fiscal_attest_eligible`**, set per camp in
    the "Fiscal attest" card on the admin product form (and converts/removes the
    `fiscal_attest_eligible` attribute an earlier 1.1.0 created).

## National number

### Encryption key (required)

Every stored national number is encrypted (AES-256-GCM, ADR-0012) with a key that
comes only from the environment, never from the database. While the plugin is
enabled, the shop **does not start** without a valid key. Put it in `.env`:

```
NATIONAL_NUMBER_KEY_CURRENT=1
NATIONAL_NUMBER_KEY_1=<32 random bytes, base64>
```

Generate a key with:

```
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

- **Back the key up separately from the database.** Losing it makes every stored
  national number unreadable; a database dump without it reveals nothing.
- **Rotating:** add `NATIONAL_NUMBER_KEY_2=<new key>`, set
  `NATIONAL_NUMBER_KEY_CURRENT=2` and keep `NATIONAL_NUMBER_KEY_1` set. Old values
  keep opening with key 1; a value moves to key 2 whenever it is saved again.
  Remove key 1 only when nothing encrypted with it is left.
- In Docker, pass the variables to the running container (not the image build:
  `npm run build` doesn't check the key).
- Stored values look like `nn:v1:...`. A plain number in the database is refused
  with an error: clear it, and type it again.

All encryption is in `src/lib/nationalNumberStore.ts`; nothing else reads or writes
a stored national number directly.

### Removing all national numbers

To wipe every stored national number, for example after losing the key or to clean
a development database, run this in one transaction. It clears customers and
participants, and also every copy: carts, registrations (copies from before
`Version-2.0.0`), attest payer rows, attest snapshots and the stored Belcotax XML
files. The attests themselves stay, but
without national numbers: they have to be typed again before a new export.

```sql
BEGIN;

-- Customers (payers) and participants (children)
UPDATE customer SET national_number = NULL WHERE national_number IS NOT NULL;
UPDATE participant SET national_number = NULL WHERE national_number IS NOT NULL;

-- Carts and registrations
UPDATE cart SET payer_national_number = NULL WHERE payer_national_number IS NOT NULL;
UPDATE cart_item_registration
   SET extra_data = (extra_data::jsonb - 'national_number' - 'payer_national_number')::json
 WHERE extra_data IS NOT NULL AND json_typeof(extra_data) = 'object'
   AND (extra_data::jsonb ? 'national_number' OR extra_data::jsonb ? 'payer_national_number');
UPDATE order_item_registration
   SET extra_data = (extra_data::jsonb - 'national_number' - 'payer_national_number')::json
 WHERE extra_data IS NOT NULL AND json_typeof(extra_data) = 'object'
   AND (extra_data::jsonb ? 'national_number' OR extra_data::jsonb ? 'payer_national_number');

-- Fiscal attests: payer rows, snapshots and stored Belcotax XML
UPDATE fiscal_attest_payer SET national_number = NULL WHERE national_number IS NOT NULL;
UPDATE fiscal_attest
   SET data = jsonb_set(jsonb_set(data, '{child,nationalNumber}', 'null'), '{payer,nationalNumber}', 'null')
 WHERE data ? 'child' AND data ? 'payer';
UPDATE fiscal_attest_batch SET xml_file = NULL WHERE xml_file IS NOT NULL;

COMMIT;
```

A batch without its XML file can no longer be downloaded again; generate a new
export when needed. The first two statements alone clear customers and
participants, but leave the copies above in place.

### Where it shows up

There is no separate "registration" form in the data model — a `registration` row
is just a link between a `participant` and a product/camp, with no personal-data
columns of its own (`packages/evercamps/src/modules/camp/migration/Version-1.0.0.ts`).
The admin "New Registration" button opens the participant form
(`/participants/new`), and editing a registration means editing the participant
(`/participants/edit/:id`). Both routes render the same shared form area
(`participantEdit+participantNew/General.tsx`, area id `participantEditGeneral`), so
a single field component wired into that area covers "create registration form",
"edit registration form", and "participant form" all at once.

- `src/pages/admin/participantEdit+participantNew/NationalNumberField.jsx` plugs
  into the `participantEditGeneral` area (`sortOrder: 25`, right after Last Name
  and before any admin-configured extra checkout fields) — no core files are
  touched. It renders the text field, fetches the
  existing value on the edit page via its own `query` export, and registers a
  client-side validation rule (`nationalNumber`) with the shared form validator.
- `src/lib/nationalNumber.js` is the framework-free checksum validator (mod 97,
  with the post-2000 birth-year adjustment), shared by both the browser bundle and
  the server-side hook below so the rule only lives in one place.
- `src/bootstrap.js` registers a `participantDataBeforeCreate` /
  `participantDataBeforeUpdate` processor (via the framework's value-processor
  registry) that re-validates server-side, so the check can't be bypassed by
  calling the admin API directly. This only affects `createParticipant` /
  `updateParticipant` (the admin form's services) — front-store checkout writes to
  the `participant` table directly and is unaffected.
- `src/graphql/types/Participant/Participant.graphql` extends the `Participant`
  GraphQL type with `nationalNumber`, so the value
  can be queried back for the edit page. No resolver is needed: the base
  participant query already selects every column, and `camelCase()` maps
  `national_number` -> `nationalNumber` automatically.
- `src/migration/Version-1.0.0.js` adds `national_number` (nullable varchar) to the
  `participant` table on next boot.

### Validation

The Belgian national number is 11 digits: `YYMMDD` (birth date, `00` used when
month/day is unknown) + a 3-digit sequence number + a 2-digit checksum. The checksum
is `97 - (first 9 digits mod 97)`; people born from 2000 onward use the same formula
with `2000000000` added to the base first (the number space was extended for the new
century), so both variants are checked. Only the checksum is validated — not the
birth-date plausibility — since the "unknown day/month" convention (`00`) makes date
validation unreliable.

The national number is always optional (#247): an empty value is accepted
everywhere, and only a typed number is checked. A child or payer without a Belgian
national number leaves it empty. Every input shows why the number is asked.

### Masked everywhere

No screen or API ever gets a full number back (#249, ADR-0012), for admins and
customers alike: GraphQL (`Customer`, `Participant`, `Cart`, the split with the other
parent), the fiscal attest preview and corrections, and the save APIs all give it
masked as `85.07.30-***.**`, with `hasNationalNumber` where it helps. Only the attest
PDFs and the Belcotax XML contain the full number. There is no reveal button.

Every input works the same way: a saved number stays in the input masked, with a
check mark. Sent back as it is, it keeps the saved number; typing replaces it (the
first keystroke replaces the whole masked value); an emptied input removes it. On the
payment step the full number exists only in the browser while it is typed.

Copies are kept to the minimum: the child's number on the participant, the payer's on
the customer, the declared one on the attest payer row, and the payer's on the cart
until the order is placed. Order lines keep no copy (`Version-2.0.0` drops
`order_item_registration.payer_national_number`), and the cart's numbers are cleared
once the order is placed.

## Enable the extension

Registered in `config/default.json`:

```json
{
  "system": {
    "extensions": [
      {
        "name": "belgian-administration",
        "resolve": "content/plugins/belgian-administration",
        "enabled": true,
        "priority": 100
      }
    ]
  }
}
```

Migrations are tracked per plugin name. After the rename, `Version-1.0.0` runs once
more under `belgian-administration` (harmless: `ADD COLUMN IF NOT EXISTS`), and
`Version-1.1.0` removes the old `national-number-field` migration row and carries over a
`plugin_enabled.national-number-field` override from `/plugin-management`.

> **Warning**
> Enabling/disabling the extension requires running `npm run build` (or restarting
> `npm run dev`) again, and migrations run automatically the next time the app boots.
> In production the plugin needs its `dist/` folder: `npm run compile` builds it.
