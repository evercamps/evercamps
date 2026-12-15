import { Card } from '@components/admin/cms/Card';
import Button from '@components/form/Button';
import { DateText } from '@components/form/fields/DateText';
import { Input } from '@components/form/fields/Input';
import { Select } from '@components/form/fields/Select';
import { Toggle } from '@components/form/fields/Toggle';
import axios from 'axios';
import React from 'react';
import { toast } from 'react-toastify';

// An automatic discount (ADR-0016): an amount off each registration whose
// line meets all of the conditions the organiser added. Without conditions
// it applies to every registration; "Order placed between" makes it an early
// bird, "Only extra participants with the same ..." a sibling discount.

interface ConditionType {
  type: string;
  label: string;
}

interface Condition {
  type: string;
  from?: string | null;
  to?: string | null;
  attributeId?: number | string | null;
}

interface AttributeRow {
  attributeId: string;
  attributeName: string;
  role: string;
}

interface AutomaticDiscount {
  uuid: string;
  name: string;
  amount: number;
  status: boolean;
  combines: boolean;
  conditions: Condition[];
  updateApi: string;
}

interface AutomaticDiscountFormProps {
  automaticDiscount: AutomaticDiscount | null;
  conditionTypes: ConditionType[];
  allAttributes: { items: AttributeRow[] };
  createApi: string;
  gridUrl: string;
}

function ConditionFields({
  condition,
  variantAttributes,
  onChange
}: {
  condition: Condition;
  variantAttributes: AttributeRow[];
  onChange: (condition: Condition) => void;
}) {
  if (condition.type === 'order_placed_between') {
    return (
      <div className="grid grid-cols-2 gap-4">
        <DateText
          name="from"
          label="From"
          instruction="Leave empty for no start"
          value={condition.from ?? ''}
          onChange={(from) => onChange({ ...condition, from })}
        />
        <DateText
          name="to"
          label="Until (this day included)"
          instruction="Leave empty for no end"
          value={condition.to ?? ''}
          onChange={(to) => onChange({ ...condition, to })}
        />
      </div>
    );
  }
  if (condition.type === 'same_variant_attribute') {
    return (
      <Select
        name="attributeId"
        instruction="The first participant in each group pays full price; every other participant gets the discount. Each participant counts once."
        value={condition.attributeId ? String(condition.attributeId) : ''}
        options={variantAttributes.map((a) => ({ value: a.attributeId, text: a.attributeName }))}
        onChange={(e) => onChange({ ...condition, attributeId: e.target.value })}
      />
    );
  }
  return null;
}

function newCondition(type: string): Condition {
  if (type === 'order_placed_between') return { type, from: '', to: '' };
  if (type === 'same_variant_attribute') return { type, attributeId: '' };
  return { type };
}

export default function AutomaticDiscountForm({
  automaticDiscount,
  conditionTypes,
  allAttributes,
  createApi,
  gridUrl
}: AutomaticDiscountFormProps) {
  const variantAttributes = (allAttributes?.items ?? [])
    .filter((a) => a.role === 'variant')
    .sort((a, b) => a.attributeName.localeCompare(b.attributeName, 'nl', { numeric: true }));

  const [name, setName] = React.useState(automaticDiscount?.name ?? '');
  const [amount, setAmount] = React.useState(
    automaticDiscount ? String(automaticDiscount.amount).replace('.', ',') : ''
  );
  const [status, setStatus] = React.useState(automaticDiscount?.status ?? true);
  const [combines, setCombines] = React.useState(automaticDiscount?.combines ?? true);
  const [conditions, setConditions] = React.useState<Condition[]>(automaticDiscount?.conditions ?? []);
  const [errors, setErrors] = React.useState<{ name?: string; amount?: string }>({});
  const [saving, setSaving] = React.useState(false);

  const labelOf = (type: string) => conditionTypes.find((t) => t.type === type)?.label ?? type;
  const available = conditionTypes.filter((t) => !conditions.some((c) => c.type === t.type));

  const save = async () => {
    const nextErrors: typeof errors = {};
    if (!name.trim()) nextErrors.name = 'Name is required';
    if (!amount.trim()) nextErrors.amount = 'Amount is required';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    const payload = { name: name.trim(), amount, status, combines, conditions };
    const response = automaticDiscount
      ? await axios.patch(automaticDiscount.updateApi, payload, { validateStatus: () => true })
      : await axios.post(createApi, payload, { validateStatus: () => true });
    setSaving(false);
    if (response.status !== 200 || response.data?.error) {
      toast.error(response.data?.error?.message ?? 'Could not save the automatic discount');
      return;
    }
    if (automaticDiscount) {
      toast.success('Automatic discount saved');
      window.location.reload();
    } else {
      window.location.href = response.data.data.editUrl ?? gridUrl;
    }
  };

  return (
    <>
      <div className="grid grid-cols-1 gap-8">
        <Card title="General">
          <Card.Session>
            <Input
              name="name"
              label="Name"
              instruction="Customers see this name in their cart and order, e.g. Broer/zus-korting"
              value={name}
              error={errors.name}
              onChange={(e) => setName(e.target.value)}
            />
          </Card.Session>
          <Card.Session>
            <Input
              name="amount"
              label="Amount off each registration"
              prefix="€"
              inputMode="decimal"
              placeholder="10,00"
              value={amount}
              error={errors.amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Card.Session>
          <Card.Session>
            <Toggle
              name="status"
              label="Enabled"
              value={status}
              onChange={(value) => setStatus(Boolean(value))}
            />
          </Card.Session>
          <Card.Session>
            <Toggle
              name="combines"
              label="Combines with other automatic discounts"
              instruction="When off, and several automatic discounts that don't combine apply to the same registration, only the largest of those applies. It always combines with a coupon."
              value={combines}
              onChange={(value) => setCombines(Boolean(value))}
            />
          </Card.Session>
        </Card>

        <Card title="Conditions">
          <Card.Session>
            <div className="text-textSubdued">
              {conditions.length === 0
                ? 'Without conditions the discount applies to every registration. Admin orders never get an automatic discount.'
                : 'A registration gets the discount when all of these are met. Admin orders never get an automatic discount.'}
            </div>
          </Card.Session>
          {conditions.map((condition, index) => (
            <Card.Session key={condition.type}>
              <div className="flex justify-between items-center mb-2">
                <span className="font-semibold">{labelOf(condition.type)}</span>
                <a
                  href="#"
                  className="text-critical hover:underline"
                  onClick={(e) => {
                    e.preventDefault();
                    setConditions(conditions.filter((_, i) => i !== index));
                  }}
                >
                  Remove
                </a>
              </div>
              <ConditionFields
                condition={condition}
                variantAttributes={variantAttributes}
                onChange={(changed) => setConditions(conditions.map((c, i) => (i === index ? changed : c)))}
              />
            </Card.Session>
          ))}
          {available.length > 0 && (
            <Card.Session>
              <Select
                name="addCondition"
                placeholder="Add condition"
                value=""
                options={available.map((t) => ({ value: t.type, text: t.label }))}
                onChange={(e) => {
                  if (e.target.value) setConditions([...conditions, newCondition(e.target.value)]);
                }}
              />
            </Card.Session>
          )}
        </Card>
      </div>

      <div className="form-submit-button flex border-t border-divider mt-6 pt-6 justify-between">
        <Button
          title="Cancel"
          variant="critical"
          outline
          onAction={() => {
            window.location.href = gridUrl;
          }}
        />
        <Button title="Save" onAction={save} isLoading={saving} />
      </div>
    </>
  );
}

export const layout = {
  areaId: 'content',
  sortOrder: 10
};

export const query = `
  query Query {
    automaticDiscount(id: getContextValue("automaticDiscountId", null)) {
      uuid
      name
      amount
      status
      combines
      conditions
      updateApi
    }
    conditionTypes: automaticDiscountConditionTypes {
      type
      label
    }
    allAttributes: attributes(filters: [{ key: "limit", operation: eq, value: 1000 }]) {
      items {
        attributeId
        attributeName
        role
      }
    }
    createApi: url(routeId: "createAutomaticDiscount")
    gridUrl: url(routeId: "automaticDiscountGrid")
  }
`;
