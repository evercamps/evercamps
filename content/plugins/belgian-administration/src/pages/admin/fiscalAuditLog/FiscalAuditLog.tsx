import { Card } from '@components/admin/cms/Card';
import { Select } from '@components/form/fields/Select';
import React from 'react';

// The audit log of national numbers (#250, ADR-0012): who exported,
// downloaded, edited or cleared them, when, and whose they were. Never the
// number itself. Names are the current ones (anonymised people show none).

interface AuditRow {
  id: number;
  createdAt: string;
  actor: 'admin' | 'system';
  adminName: string | null;
  action: string;
  actionLabel: string;
  customerName: string | null;
  participantName: string | null;
  summary: string;
}

interface Props {
  auditLogUrl: string;
  fiscalAuditLog: {
    rows: AuditRow[];
    total: number;
    page: number;
    limit: number;
    action: string | null;
    year: number | null;
    actions: { value: string; label: string }[];
  } | null;
}

function urlWith(base: string, params: Record<string, string | number | null | undefined>) {
  const query = Object.entries(params)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)
    .join('&');
  return query ? `${base}?${query}` : base;
}

const dateTime = (value: string) =>
  new Date(value).toLocaleString('nl-BE', { dateStyle: 'short', timeStyle: 'short' });

export default function FiscalAuditLog({ auditLogUrl, fiscalAuditLog: log }: Props) {
  if (!log) {
    return null;
  }
  const auditAction = log.action;
  const auditYear = log.year;
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: 6 }, (_, i) => thisYear - i);
  const pages = Math.max(1, Math.ceil(log.total / log.limit));
  const go = (params: { action?: string | null; year?: number | string | null; page?: number }) => {
    window.location.href = urlWith(auditLogUrl, {
      action: params.action !== undefined ? params.action : auditAction,
      year: params.year !== undefined ? params.year : auditYear,
      page: params.page
    });
  };

  return (
    <div className="main-content-inner">
      <Card>
        <Card.Session>
          <div className="grid grid-cols-2 gap-4 mb-4">
            <Select
              name="action"
              label="Action"
              value={auditAction ?? ''}
              placeholder="All actions"
              options={log.actions.map((a) => ({ value: a.value, text: a.label }))}
              onChange={(e) => go({ action: e.target.value || null })}
            />
            <Select
              name="year"
              label="Year"
              value={auditYear ?? ''}
              placeholder="All years"
              options={years.map((y) => ({ value: y, text: String(y) }))}
              onChange={(e) => go({ year: e.target.value || null })}
            />
          </div>
          {log.rows.length === 0 ? (
            <div className="text-textSubdued">Nothing logged yet.</div>
          ) : (
            <table className="listing">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Admin user</th>
                  <th>Action</th>
                  <th>Whose</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {log.rows.map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap">{dateTime(row.createdAt)}</td>
                    <td>{row.actor === 'system' ? 'System' : row.adminName ?? '(deleted admin user)'}</td>
                    <td>{row.actionLabel}</td>
                    <td>
                      {row.participantName}
                      {row.customerName && (
                        <div className={row.participantName ? 'text-xs text-textSubdued' : ''}>{row.customerName}</div>
                      )}
                      {!row.participantName && !row.customerName && <span className="text-textSubdued">–</span>}
                    </td>
                    <td className="text-sm">{row.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {pages > 1 && (
            <div className="flex gap-4 items-center mt-4">
              {log.page > 1 && (
                <a className="text-interactive hover:underline" href="#" onClick={(e) => { e.preventDefault(); go({ page: log.page - 1 }); }}>
                  Newer
                </a>
              )}
              <span className="text-textSubdued">
                Page {log.page} of {pages} ({log.total} entries)
              </span>
              {log.page < pages && (
                <a className="text-interactive hover:underline" href="#" onClick={(e) => { e.preventDefault(); go({ page: log.page + 1 }); }}>
                  Older
                </a>
              )}
            </div>
          )}
        </Card.Session>
      </Card>
    </div>
  );
}

export const layout = {
  areaId: 'content',
  sortOrder: 10
};

export const query = `
  query Query($action: String, $year: Int, $page: Int) {
    auditLogUrl: url(routeId: "fiscalAuditLog")
    fiscalAuditLog(action: $action, year: $year, page: $page) {
      rows {
        id
        createdAt
        actor
        adminName
        action
        actionLabel
        customerName
        participantName
        summary
      }
      total
      page
      limit
      action
      year
      actions {
        value
        label
      }
    }
  }
`;

export const variables = `
{
  action: getContextValue("auditAction"),
  year: getContextValue("auditYear"),
  page: getContextValue("auditPage")
}
`;
