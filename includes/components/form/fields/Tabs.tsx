import React from 'react';

// Tabs to switch between modes of one form, e.g. "Existing customer" /
// "New customer" (docs/agents/ui.md). Use them instead of radios when each
// choice shows its own fields underneath.

interface TabsProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  tabs: { value: T; label: React.ReactNode }[];
}

function Tabs<T extends string>({ value, onChange, tabs }: TabsProps<T>) {
  return (
    <div className="flex border-b border-divider mb-6" role="tablist">
      {tabs.map((tab) => {
        const active = tab.value === value;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.value)}
            className={`px-6 py-3 -mb-px border-b-2 ${
              active
                ? 'border-interactive text-interactive font-semibold'
                : 'border-transparent text-textSubdued hover:text-secondary hover:border-divider'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

export { Tabs };
