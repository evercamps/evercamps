# National numbers are encrypted, kept in as few places as possible, and never shown in full on screen

A national number is a sensitive identifier that the belgian-administration plugin needs only for fiscal attests. The plugin therefore treats it as follows, all inside the plugin:

- **Fewer copies.** It is stored on the participant (child), on the customer (payer), on the attest payer row (what was declared) and on the cart until the order is placed. It is no longer copied into registration answers or onto order lines.
- **Encryption at rest.** Every stored value is encrypted in the application (AES-256-GCM) with a key that comes from the environment or a secrets file, never from the database or its settings, so a database dump alone reveals nothing. Values carry a key version so the key can be rotated. Nothing searches on the number, so no searchable index is needed.
- **Never shown in full on screen.** Admin screens, grids and exports always show it masked (`85.07.30-***.**`); there is no reveal button. Only the Belcotax XML and the attest PDFs contain the full number. On the storefront the account page shows it masked; the payment step shows in full only a number typed in that checkout. To change a number, you type it again.
- **Who can produce attests.** A "Fiscal data" admin permission is needed to generate and download the Belcotax XML and attest PDFs and to read the audit log.
- **Audit log.** Who did what and when (attest export, PDF download, edit, automatic clearing), and whose number, never the number itself.
- **Leak paths.** Never in URLs; the logger redacts it; error messages never repeat it; emails never contain it.
- **Clearing.** The attests of income year Y are given out in Y+1. From 1 January of Y+2 (Brussels time) year Y is closed: its attests can no longer be generated, corrected, exported or downloaded (admin and storefront), and the admin page shows only a summary. A weekly job (Monday 03:00) then clears, once per closed year, the numbers on its attest payer rows and attest snapshots and drops its stored Belcotax XML. The same job clears the number of every participant without a registration, and of every customer without an order (or child with a registration), for a camp in the previous year or later, so in year C a number is only kept with a camp in C-1 or later; a number saved without any camp is cleared too. Carts not touched since before 1 January of C-1 lose their payer number. Each clearing is in the audit log as a system action. Keeping the attest itself is the parent's responsibility, not the organiser's.

## Considered Options

- **Disk or database encryption only.** Rejected: it does not protect against a leaked dump, a backup or anyone with database access.
- **A "show" button for permitted admins.** Rejected: nobody needs the full number on screen; the attests and Belcotax files are the only places it is used.
- **Masking on the payment step too.** Rejected for numbers typed during that checkout: the parent is entering it right now. A saved number is still masked there.

## Consequences

- Admins can't read a number back to a parent over the phone; the parent has to retype it.
- Losing the encryption key makes every stored number unreadable; the key must be backed up separately from the database.
- Old plain-text copies (registration answers, order lines) are removed by a migration, and existing values are encrypted.
- A closed year can't be corrected any more; a correction for it has to be made by hand in Belcotax-on-web.
- A parent who saves a national number without booking a camp loses it at the next weekly run.
- When a customer or participant is anonymised (ADR 0011), the plugin clears their national numbers too.
