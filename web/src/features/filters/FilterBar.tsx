import * as Menu from "@radix-ui/react-dropdown-menu";
import { type ReactNode, type Ref, useRef } from "react";
import menuStyles from "../../app/TopBar.module.css";
import { type BoardCard, PRIORITIES } from "../../shared/api/types";
import { Chevron } from "../../shared/ui/Chevron";
import { Priority } from "../../shared/ui/Priority";
import { DUE_FILTERS, type DueFilter, type Filters, isFiltering, matches, NO_FILTERS } from "./filters";
import styles from "./filters.module.css";

type Props = { filters: Filters; onChange: (next: Filters) => void; cards: BoardCard[] };

/** Narrow the cards by priority and due date (FR-FILTER-01). While that's on, it says so and clears in one click. */
export function FilterBar({ filters, onChange, cards }: Props) {
  const first = useRef<HTMLButtonElement>(null);
  const filtering = isFiltering(filters);

  return (
    <section className={styles.bar} aria-label="Filters">
      <FilterMenu
        ref={first}
        name="Priority"
        options={PRIORITIES.map((p) => ({ value: p, label: capitalize(p), show: <Priority value={p} size={13} /> }))}
        chosen={filters.priority}
        onChange={(priority) => onChange({ ...filters, priority })}
      />
      <FilterMenu
        name="Due date"
        options={(Object.keys(DUE_FILTERS) as DueFilter[]).map((d) => ({ value: d, label: DUE_FILTERS[d] }))}
        chosen={filters.due}
        onChange={(due) => onChange({ ...filters, due })}
      />
      <output className={styles.summary}>
        {filtering && `Showing ${cards.filter((c) => matches(c, filters)).length} of ${cards.length} Quests`}
      </output>
      {filtering && (
        <button
          type="button"
          className={styles.clear}
          onClick={() => {
            onChange(NO_FILTERS);
            first.current?.focus();   // this button is about to go away
          }}
        >
          Clear filters
        </button>
      )}
    </section>
  );
}

type Option<T> = { value: T; label: string; show?: ReactNode };

/** One filter: a button naming what's chosen, and a menu to tick any number of options. It stays open while ticking. */
function FilterMenu<T extends string>({ name, options, chosen, onChange, ref }: {
  name: string;
  options: Option<T>[];
  chosen: T[];
  onChange: (next: T[]) => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  const labels = options.filter((o) => chosen.includes(o.value)).map((o) => o.label).join(", ");
  return (
    <Menu.Root>
      <Menu.Trigger ref={ref} className={`${styles.trigger} ${labels ? styles.on : ""}`}>
        <span className={styles.name}>{name}</span>{" "}
        <span className={styles.chosen}>{labels || "Any"}</span>
        <Chevron />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className={menuStyles.menu} align="start" sideOffset={4} aria-label={name}>
          {options.map(({ value, label, show }) => (
            <Menu.CheckboxItem
              key={value}
              className={menuStyles.menuItem}
              checked={chosen.includes(value)}
              onCheckedChange={(on) => onChange(on ? [...chosen, value] : chosen.filter((v) => v !== value))}
              onSelect={(event) => event.preventDefault()}
            >
              <span className={styles.box} aria-hidden="true"><Menu.ItemIndicator className={styles.tick} /></span>
              {show ?? label}
            </Menu.CheckboxItem>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

const capitalize = (word: string) => word[0]!.toUpperCase() + word.slice(1);
