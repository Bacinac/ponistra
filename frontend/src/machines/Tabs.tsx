import { useState, type ReactNode } from 'react';

export interface Tab {
  id: string;
  label: string;
  content: () => ReactNode;
}

/** The details of one thing, one kind at a time, the first open. */
export function Tabs({ label, tabs }: { label: string; tabs: Tab[] }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const open = tabs.find((each) => each.id === chosen) ?? tabs[0];
  return (
    <div className="flex flex-col gap-3">
      <div
        role="tablist"
        aria-label={label}
        className="flex gap-1 overflow-x-auto border-b border-line pb-2"
      >
        {tabs.map((each) => (
          <button
            key={each.id}
            type="button"
            role="tab"
            aria-selected={each === open}
            onClick={() => setChosen(each.id)}
            className="shrink-0 rounded-lg px-2 py-1 text-sm aria-selected:bg-selected"
          >
            {each.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={open.label} className="flex min-w-0 flex-col gap-4">
        {open.content()}
      </div>
    </div>
  );
}
