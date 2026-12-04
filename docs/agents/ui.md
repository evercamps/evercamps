# Admin UI conventions

Read before building or changing a screen in the admin (`core/modules/*/pages/admin`, `core/components/admin`, a plugin's admin pages) or a shared component used on both sides (such as `core/components/common/ParticipantFieldInputs.tsx`). Storefront themes are free to draw their own inputs (ADR-0005).

Most of these rules exist because the shared form styles (`includes/components/form/Field.scss`) assume the shared field markup. A plain input often renders invisible or can't be clicked, with no error anywhere.

1. **Form fields come from the shared components.** Use `Field` inside a `Form`, or the field components in `includes/components/form/fields/`: `Input`, `Select`, `TextArea`, `Checkbox`, `Radio`, `Toggle`. They draw the `field-wrapper` / `field-border` markup that gives a field its border. A plain `<input>`, `<select>` or `<textarea>` with only a `form-field` class has no border.

2. **No plain radios or checkboxes.** `Field.scss` shrinks every radio and checkbox input to nothing; the shared components draw the circle or check box in a span after it. Use `Radio` / `Checkbox`, or `RadioOption` for a choice whose label has more than one line.

3. **Text boxes are `text`, `email`, `password` or `tel` only.** Only those get the form styles; any other type (`number`, `date`) sits under the field border and can't be clicked. For numbers and money, use `text` with `inputMode="decimal"` or `"numeric"`, and let the server read a decimal comma.

4. **Dates are typed as DD-MM-YYYY.** Use the `dateText` field type (`DateText`): it fills in the dashes while typing, shows a stored date as DD-MM-YYYY, and the server stores YYYY-MM-DD (`includes/lib/util/dateText.ts`). No calendar pickers for dates years back, such as a birth date.

5. **Modes of one form are tabs.** When each choice shows its own fields underneath ("Existing customer" / "New customer"), use `Tabs`, not radios.

6. **Spacing and colours are Tailwind utilities with the admin colour names** (`text-interactive`, `text-critical`, `text-textSubdued`, `border-divider`, see `core/modules/cms/services/tailwind.admin.config.js`), never hex values. A class used for the first time only works after `npm run compile` (see CLAUDE.md).
