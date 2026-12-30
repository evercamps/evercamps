import { Checkbox } from '@components/form/fields/Checkbox';
import Modal from '@components/modal/Modal';
import React from 'react';
import { toast } from 'react-toastify';
import { useClient } from 'urql';
import * as XLSX from 'xlsx';
import { _ } from '../../../../lib/locale/translate/_.js';

// The registrations export dialog (#228). "Export to Excel" opens it: the
// organiser ticks columns in groups, then the rows of the current filter (or
// only the ticked registrations) are fetched from the registration export
// service and written to an .xlsx file in the browser. The last choice of
// columns is remembered in this browser.

const ColumnsQuery = `
  query RegistrationExportColumns {
    registrationExportColumns {
      columns { key heading group }
      defaultKeys
    }
  }
`;

const RowsQuery = `
  query RegistrationExportRows($keys: [String!]!, $filters: [FilterInput], $registrationIds: [Int!]) {
    registrationExportRows(keys: $keys, filters: $filters, registrationIds: $registrationIds) {
      columns { key }
      headings
      rows
    }
  }
`;

const STORAGE_KEY = 'evercamps.registrationExport.columns';

interface ExportColumn {
  key: string;
  heading: string;
  group: string;
}

interface Filter {
  key: string;
  operation: string;
  value: string;
}

const GROUP_TITLES: Record<string, string> = {
  registration: _('Registration'),
  participant: _('Participant'),
  participant_fields: _('Participant fields'),
  registration_fields: _('Registration fields'),
  customer: _('Customer'),
  order: _('Order')
};

// The fixed columns' headings, translated here; participant and
// registration fields keep the label from Camp settings that the server sends.
const HEADINGS: Record<string, string> = {
  'registration.id': _('ID'),
  'registration.product': _('Product'),
  'registration.variant': _('Variant'),
  'participant.first_name': _('First name'),
  'participant.last_name': _('Last name'),
  'customer.first_name': _('Customer first name'),
  'customer.last_name': _('Customer last name'),
  'customer.email': _('Customer email'),
  'customer.phone': _('Phone number'),
  'customer.street': _('Street'),
  'customer.postcode': _('Postcode'),
  'customer.city': _('City'),
  'customer.country': _('Country'),
  'order.number': _('Order number'),
  'order.line_price': _('Line price'),
  'order.payment_status': _('Payment status')
};

function headingOf(key: string, heading: string): string {
  return HEADINGS[key] ?? heading;
}

// Pagination is not a filter of the export: it holds every row the filter shows.
const NOT_EXPORT_FILTERS = new Set(['page', 'limit', 'od', 'ob']);

function exportFilters(currentFilters: Filter[]): Filter[] {
  return currentFilters
    .filter((filter) => !NOT_EXPORT_FILTERS.has(filter.key))
    .map(({ key, operation, value }) => ({ key, operation, value: String(value) }));
}

function storedKeys(): string[] | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed.map(String) : null;
  } catch {
    return null;
  }
}

function storeKeys(keys: string[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // Private mode or storage full: the choice is just not remembered
  }
}

interface ExportRegistrationsProps {
  modal: {
    state: { showing: boolean; closing: boolean };
    className: string;
    closeModal: () => void;
    onAnimationEnd: () => void;
  };
  currentFilters: Filter[];
  // The ticked rows; empty = every row of the current filter
  registrationIds: number[];
}

export function ExportRegistrations({ modal, currentFilters, registrationIds }: ExportRegistrationsProps) {
  const client = useClient();
  const [columns, setColumns] = React.useState<ExportColumn[] | null>(null);
  const [checked, setChecked] = React.useState<string[]>([]);
  const [message, setMessage] = React.useState<string | null>(null);
  const [exporting, setExporting] = React.useState(false);

  React.useEffect(() => {
    if (!modal.state.showing || modal.state.closing) {
      return;
    }
    setMessage(null);
    client
      .query(ColumnsQuery, {}, { requestPolicy: 'network-only' })
      .toPromise()
      .then((result) => {
        if (result.error || !result.data) {
          setMessage(result.error?.message ?? _('The columns could not be loaded'));
          return;
        }
        const offered: ExportColumn[] = result.data.registrationExportColumns.columns;
        const offeredKeys = new Set(offered.map((column) => column.key));
        const remembered = storedKeys();
        setColumns(offered);
        setChecked(
          (remembered ?? result.data.registrationExportColumns.defaultKeys).filter((key: string) =>
            offeredKeys.has(key)
          )
        );
      });
  }, [modal.state.showing]);

  const toggle = (key: string, on: boolean) => {
    setChecked((keys) => (on ? [...keys.filter((k) => k !== key), key] : keys.filter((k) => k !== key)));
  };

  const doExport = async () => {
    if (exporting) return;
    if (checked.length === 0) {
      setMessage(_('Choose at least one column'));
      return;
    }
    setMessage(null);
    setExporting(true);
    storeKeys(checked);
    const result = await client
      .query(
        RowsQuery,
        registrationIds.length > 0
          ? { keys: checked, registrationIds }
          : { keys: checked, filters: exportFilters(currentFilters) },
        { requestPolicy: 'network-only' }
      )
      .toPromise();
    setExporting(false);
    if (result.error || !result.data) {
      toast.error(result.error?.message ?? _('The export failed'));
      return;
    }
    const { columns: exported, headings, rows } = result.data.registrationExportRows;
    if (rows.length === 0) {
      setMessage(_('No registrations to export'));
      return;
    }
    const sheetHeadings = exported.map((column: { key: string }, i: number) => headingOf(column.key, headings[i]));
    const worksheet = XLSX.utils.aoa_to_sheet([sheetHeadings, ...rows]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Registrations');
    XLSX.writeFile(workbook, 'registrations.xlsx');
    modal.closeModal();
  };

  const groups = columns
    ? columns.reduce<{ group: string; columns: ExportColumn[] }[]>((list, column) => {
        const last = list[list.length - 1];
        if (last && last.group === column.group) {
          last.columns.push(column);
        } else {
          list.push({ group: column.group, columns: [column] });
        }
        return list;
      }, [])
    : [];

  return (
    <Modal
      modal={modal}
      title={_('Export to Excel')}
      primaryAction={{ title: exporting ? _('Exporting...') : _('Export'), onAction: doExport }}
    >
      <>
        <p className="mb-4 text-textSubdued">
          {registrationIds.length > 0
            ? _('Only the ${count} ticked registrations are exported.', { count: String(registrationIds.length) })
            : _('Every registration the current filter shows is exported.')}
        </p>
        {message && <p className="mb-4 text-critical">{message}</p>}
        {!columns && !message && <p>{_('Loading...')}</p>}
        <div className="grid grid-cols-2 gap-8">
          {groups.map(({ group, columns: groupColumns }) => (
            <div key={group}>
              <h3 className="mb-2">{GROUP_TITLES[group] ?? group}</h3>
              {groupColumns.map((column) => (
                <Checkbox
                  key={column.key}
                  label={headingOf(column.key, column.heading)}
                  isChecked={checked.includes(column.key)}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => toggle(column.key, e.target.checked)}
                />
              ))}
            </div>
          ))}
        </div>
      </>
    </Modal>
  );
}
