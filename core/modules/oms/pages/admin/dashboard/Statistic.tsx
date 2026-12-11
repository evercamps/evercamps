import { Card } from '@components/admin/cms/Card';
import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import './Statistic.scss';

interface SaleStatisticProps {
  api: string;
}

interface SaleStatisticData {
  time: string;
  total: number;
  count: number;
}

interface YearlyMonth {
  time: string;
  // null for months still to come
  total: number | null;
  count: number | null;
  previousTotal: number;
  previousCount: number;
}

interface YearlyData {
  year: number;
  months: YearlyMonth[];
}

type Period = 'daily' | 'weekly' | 'monthly' | 'yearly';

// Categorical slots 1 and 2; last year is also dashed, so the two lines
// differ by more than colour.
const THIS_YEAR_COLOR = '#257de0';
const LAST_YEAR_COLOR = '#f47230';

const euro = (value: number) =>
  new Intl.NumberFormat('nl-BE', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0
  }).format(value);

function YearlyChart({ data }: { data: YearlyData }) {
  const { year, months } = data;
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const sofar = months.filter((m) => m.total !== null);
  const thisYear = sum(sofar.map((m) => m.total as number));
  const thisYearCount = sum(sofar.map((m) => m.count as number));
  // Last year up to the same month, so the comparison is fair mid-year
  const lastYearSameTime = sum(months.slice(0, sofar.length).map((m) => m.previousTotal));
  const lastYearFull = sum(months.map((m) => m.previousTotal));
  const change =
    lastYearSameTime > 0
      ? Math.round(((thisYear - lastYearSameTime) / lastYearSameTime) * 100)
      : null;

  return (
    <>
      <div className="flex gap-8 mb-4">
        <div>
          <div className="text-textSubdued text-sm">{year} so far</div>
          <div className="text-2xl font-semibold">{euro(thisYear)}</div>
          <div className="text-textSubdued text-sm">{thisYearCount} orders</div>
        </div>
        <div>
          <div className="text-textSubdued text-sm">{year - 1}, same period</div>
          <div className="text-2xl font-semibold">{euro(lastYearSameTime)}</div>
          <div className="text-textSubdued text-sm">
            {change === null ? '' : `${change > 0 ? '+' : ''}${change}% this year · `}
            {euro(lastYearFull)} over all of {year - 1}
          </div>
        </div>
      </div>
      <ResponsiveContainer width="100%" height={300}>
        <LineChart data={months} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
          <CartesianGrid vertical={false} stroke="#e5e5e5" />
          <XAxis dataKey="time" tickLine={false} />
          <YAxis tickFormatter={euro} tickLine={false} axisLine={false} width={80} />
          <Tooltip
            formatter={(value: number, name: string, item: any) => {
              const count =
                item.dataKey === 'total' ? item.payload.count : item.payload.previousCount;
              return [`${euro(value)} (${count} orders)`, name];
            }}
          />
          <Legend />
          <Line
            name={String(year)}
            type="monotone"
            dataKey="total"
            stroke={THIS_YEAR_COLOR}
            strokeWidth={2}
            dot={{ r: 4 }}
            connectNulls={false}
          />
          <Line
            name={String(year - 1)}
            type="monotone"
            dataKey="previousTotal"
            stroke={LAST_YEAR_COLOR}
            strokeWidth={2}
            strokeDasharray="6 4"
            dot={{ r: 4 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </>
  );
}

export default function SaleStatistic({ api }: SaleStatisticProps) {
  const [data, setData] = useState<SaleStatisticData[]>([]);
  const [yearly, setYearly] = useState<YearlyData | null>(null);
  const [period, setPeriod] = useState<Period>('yearly');
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    fetch(`${api}?period=${period}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json'
      }
    })
      .then((response) => response.json())
      .then((json: SaleStatisticData[] | YearlyData) => {
        if (Array.isArray(json)) {
          setData(json);
          setYearly(null);
        } else {
          setYearly(json);
        }
        setFetching(false);
      })
      .catch((error: Error) => {
        toast.error(error.message);
        setFetching(false);
      });
  }, [api, period]);

  if (fetching) {
    return (
      <Card title="Sale Statistics">
        <div className="skeleton-wrapper-statistic">
          <div className="skeleton" />
        </div>
      </Card>
    );
  }

  return (
    <Card
      title="Sale Statistics"
      actions={[
        {
          name: 'Daily',
          onAction: () => setPeriod('daily')
        },
        {
          name: 'Weekly',
          onAction: () => setPeriod('weekly')
        },
        {
          name: 'Monthly',
          onAction: () => setPeriod('monthly')
        },
        {
          name: 'Yearly',
          onAction: () => setPeriod('yearly')
        }
      ]}
    >
      <Card.Session>
        {period === 'yearly' && yearly ? (
          <YearlyChart data={yearly} />
        ) : data.length === 0 ? null : (
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart
              data={data}
              margin={{
                top: 5,
                right: 0,
                left: -25,
                bottom: 5
              }}
            >
              <XAxis dataKey="time" />
              <YAxis />
              <Tooltip />

              <Area
                type="monotone"
                dataKey="total"
                stackId="1"
                stroke="#8884d8"
                fill="#8884d8"
              />

              <Area
                type="monotone"
                dataKey="count"
                stackId="1"
                stroke="#82ca9d"
                fill="#82ca9d"
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </Card.Session>
    </Card>
  );
}

export const layout = {
  areaId: 'leftSide',
  sortOrder: 10
};

export const query = `
  query Query {
    api: url(routeId: "salestatistic")
  }
`;