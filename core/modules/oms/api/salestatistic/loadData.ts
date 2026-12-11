import type { Response, NextFunction } from 'express';
import { select } from '@evershop/postgres-query-builder';
import dayjs from 'dayjs';
import { pool } from '../../../../lib/postgres/connection.js';
import type { EvercampsRequest } from '../../../../types/request.js';

interface PeriodRange {
  from: string;
  to: string;
}

interface OrderStatistics {
  total: string | number;
  count: string | number;
}

type Period = 'daily' | 'weekly' | 'monthly' | 'yearly';

interface SalesResult {
  total: number | string;
  count: number | string;
  time: string;
}

interface YearlyMonth {
  time: string;
  // this year; null for months still to come
  total: number | null;
  count: number | null;
  previousTotal: number;
  previousCount: number;
}

interface EvercampsResponse extends Response {
  $body?: SalesResult[];
}

// The months of this calendar year next to the same months of last year.
// Cancelled orders aren't sales and are left out.
async function loadYearly(): Promise<{ year: number; months: YearlyMonth[] }> {
  const year = dayjs().year();
  const currentMonth = dayjs().month() + 1;
  const { rows } = await pool.query(
    `SELECT extract(year FROM created_at)::int AS year,
            extract(month FROM created_at)::int AS month,
            COALESCE(SUM(grand_total), 0)::float AS total,
            COUNT(order_id)::int AS count
     FROM "order"
     WHERE created_at >= make_date($1, 1, 1) AND created_at < make_date($1 + 2, 1, 1)
       AND status <> 'canceled'
     GROUP BY 1, 2`,
    [year - 1]
  );
  const find = (y: number, m: number) => rows.find((r: any) => r.year === y && r.month === m);
  const months: YearlyMonth[] = [];
  for (let month = 1; month <= 12; month += 1) {
    const current = find(year, month);
    const previous = find(year - 1, month);
    const future = month > currentMonth;
    months.push({
      time: dayjs(new Date(year, month - 1, 1)).format('MMM'),
      total: future ? null : current?.total ?? 0,
      count: future ? null : current?.count ?? 0,
      previousTotal: previous?.total ?? 0,
      previousCount: previous?.count ?? 0
    });
  }
  return { year, months };
}

export default async (
  request: EvercampsRequest,
  response: EvercampsResponse,
  next: NextFunction
) => {
  try {
    response.$body = [];

    const { period = 'weekly' } = request.query as {
      period?: Period;
    };

    if (period === 'yearly') {
      response.json(await loadYearly());
      return;
    }

    let i = 5;
    const result: PeriodRange[] = [];

    const today = dayjs().format('YYYY-MM-DD').toString();

    while (i >= 0) {
      result[i] = {} as PeriodRange;

      if (period === 'daily') {
        result[i].from = `${dayjs(today)
          .subtract(5 - i, 'day')
          .format('YYYY-MM-DD')} 00:00:00`;

        result[i].to = `${dayjs(today)
          .subtract(5 - i, 'day')
          .format('YYYY-MM-DD')} 23:59:59`;
      }

      if (period === 'weekly') {
        result[i].from = `${dayjs(today)
          .subtract(5 - i, 'week')
          .startOf('week')
          .format('YYYY-MM-DD')} 00:00:00`;

        result[i].to = `${dayjs(today)
          .subtract(5 - i, 'week')
          .endOf('week')
          .format('YYYY-MM-DD')} 23:59:59`;
      }

      if (period === 'monthly') {
        result[i].from = `${dayjs(today)
          .subtract(5 - i, 'month')
          .startOf('month')
          .format('YYYY-MM-DD')} 00:00:00`;

        result[i].to = `${dayjs(today)
          .subtract(5 - i, 'month')
          .endOf('month')
          .format('YYYY-MM-DD')} 23:59:59`;
      }

      i -= 1;
    }

    const results: SalesResult[] = await Promise.all(
      result.map(async (element) => {
        const query = select();

        query
          .from('order')
          .select('SUM (grand_total)', 'total')
          .select('COUNT (order_id)', 'count')
          .where('created_at', '>=', element.from)
          .and('created_at', '<=', element.to);

        query.limit(0, 1);

        const queryResult =
          (await query.execute(pool)) as OrderStatistics[];

        return {
          total: queryResult[0]?.total || 0,
          count: queryResult[0]?.count || 0,
          time: dayjs(element.to).format('MMM DD').toString()
        };
      })
    );

    response.json(results);
  } catch (error) {
    next(error);
  }
};