import { useState } from "react";
import { Link, Outlet, useLocation } from "react-router";
import { HeroBadge } from "../features/hero/HeroBadge";
import { LevelUp } from "../features/hero/LevelUp";
import { QuickAdd } from "../features/quick-add/QuickAdd";
import { useExtras } from "../shared/api/queries";
import { useShortcut } from "../shared/lib/useShortcut";
import { Button } from "../shared/ui/controls";
import { Logo } from "../shared/ui/Logo";
import styles from "./AppShell.module.css";
import { TOOLS } from "./tools";

const COLLAPSED_KEY = "norn:toolbarCollapsed";

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * The signed-in layout: a tool bar on the left (Quick add, one link per tool, your hero at the bottom) and the current page.
 * The bar can shrink to icons only; that choice is remembered in this browser.
 */
export function AppShell() {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const extras = useExtras();
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  useShortcut("q", () => setQuickAddOpen(true));

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
    } catch {
      // Not remembered, but still works for this visit.
    }
  }

  return (
    <div className={`${styles.shell} ${collapsed ? styles.collapsed : ""}`}>
      <aside className={styles.toolbar}>
        <Link to="/" className={styles.brand} aria-label="Norn home">
          <Logo size={30} />
          <span className={styles.wordmark}>Norn</span>
        </Link>

        {/* FR-QUICK-01: capture a Quest from any screen. */}
        <Button variant="accent" className={styles.quickAdd} title="Quick add (Q)" aria-keyshortcuts="Q" onClick={() => setQuickAddOpen(true)}>
          <span className={styles.plus} aria-hidden="true">+</span>
          <span className={styles.name}>Quick add</span>
          <kbd className={styles.shortcut} aria-hidden="true">Q</kbd>
        </Button>

        <nav aria-label="Tools" className={styles.tools}>
          <span className={styles.label}>Tools</span>
          <ul className={styles.list}>
            {TOOLS.filter((tool) => tool.id !== "hero" || extras.hero).map((tool) => {
              const active = tool.isActive(pathname);
              return (
                <li key={tool.id}>
                  <Link
                    to={tool.to}
                    className={`${styles.tool} ${active ? styles.active : ""}`}
                    aria-current={active ? "page" : undefined}
                    title={collapsed ? tool.name : undefined}
                  >
                    <span className={styles.icon} aria-hidden="true">{tool.icon}</span>
                    <span className={styles.name}>{tool.name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* FR-HERO-01: your hero, always in view (unless switched off in settings). */}
        {extras.hero && <HeroBadge compact={collapsed} />}

        <button
          type="button"
          className={styles.toggle}
          onClick={toggle}
          aria-label={collapsed ? "Expand tool bar" : "Collapse tool bar"}
          aria-expanded={!collapsed}
        >
          <span aria-hidden="true">{collapsed ? "»" : "«"}</span>
          <span className={styles.name}>Collapse</span>
        </button>
      </aside>

      <div className={styles.content}>
        <Outlet />
      </div>
      <QuickAdd open={quickAddOpen} onOpenChange={setQuickAddOpen} />
      {/* FR-HERO-01: celebrates a level up from whichever tool is open. */}
      {extras.hero && <LevelUp />}
    </div>
  );
}
