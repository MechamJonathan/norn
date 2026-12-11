import * as Menu from "@radix-ui/react-dropdown-menu";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useLogout, useMe, useSagas } from "../shared/api/queries";
import type { Saga } from "../shared/api/types";
import { Frame } from "../shared/ui/Frame";
import { Logo } from "../shared/ui/Logo";
import { setTheme, THEMES, type Theme, useTheme } from "../shared/ui/theme";
import { NewSagaDialog } from "../features/sagas/NewSagaDialog";
import { rememberSaga } from "../features/sagas/lastSaga";
import styles from "./TopBar.module.css";

/** The framed top bar from the design board: logo, Saga switcher, tabs, account. */
/** `section` is the name shown in the centre, e.g. "Board" or "Sagas". */
export function TopBar({ currentSaga, section = "Board" }: { currentSaga?: Saga; section?: string }) {
  const sagas = useSagas();
  const me = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const [newSagaOpen, setNewSagaOpen] = useState(false);
  const theme = useTheme();

  function openSaga(saga: Saga) {
    rememberSaga(saga.key);
    navigate(`/s/${saga.key}/board`);
  }

  return (
    <header className={styles.header}>
      <Frame>
        <nav className={styles.bar} aria-label="Main">
          <div className={styles.left}>
            <Logo size={30} />
            <Menu.Root>
              <Menu.Trigger className={styles.sagaButton} aria-label="Switch Saga">
                {currentSaga ? (
                  <>
                    <span className={styles.key}>{currentSaga.key}</span>
                    <span>{currentSaga.name}</span>
                  </>
                ) : (
                  <span>Choose a Saga</span>
                )}
                <Chevron />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content className={styles.menu} align="start" sideOffset={6}>
                  <Menu.Label className={styles.menuLabel}>Your Sagas</Menu.Label>
                  {sagas.data?.map((saga) => (
                    <Menu.Item key={saga.id} className={styles.menuItem} onSelect={() => openSaga(saga)}>
                      <span className={styles.key}>{saga.key}</span> {saga.name}
                    </Menu.Item>
                  ))}
                  <Menu.Separator className={styles.separator} />
                  <Menu.Item className={styles.menuItem} onSelect={() => setNewSagaOpen(true)}>+ New Saga</Menu.Item>
                  <Menu.Item className={styles.menuItem} onSelect={() => navigate("/sagas")}>Manage Sagas…</Menu.Item>
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          </div>

          <div className={styles.tabs}>
            <span className={styles.tabArrow} aria-hidden="true">◁</span>
            <span className={styles.activeTab} aria-current="page">{section}</span>
            <span className={styles.tabArrow} aria-hidden="true">▷</span>
          </div>

          <div className={styles.right}>
            <Menu.Root>
              <Menu.Trigger className={styles.account} aria-label={`Account: ${me.data?.displayName ?? ""}`}>
                <span className={styles.initials}><span>{initials(me.data?.displayName)}</span></span>
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content className={styles.menu} align="end" sideOffset={6}>
                  <Menu.Label className={styles.menuLabel}>{me.data?.email}</Menu.Label>
                  <Menu.Separator className={styles.separator} />
                  <Menu.Label className={styles.menuLabel}>Theme</Menu.Label>
                  <Menu.RadioGroup value={theme} onValueChange={(value) => setTheme(value as Theme)}>
                    {THEMES.map((t) => (
                      <Menu.RadioItem key={t.id} value={t.id} className={styles.menuItem}>
                        {t.name}
                        <Menu.ItemIndicator className={styles.check}>✓</Menu.ItemIndicator>
                      </Menu.RadioItem>
                    ))}
                  </Menu.RadioGroup>
                  <Menu.Separator className={styles.separator} />
                  <Menu.Item
                    className={styles.menuItem}
                    onSelect={() => logout.mutate(undefined, { onSuccess: () => navigate("/login", { replace: true }) })}
                  >
                    Log out
                  </Menu.Item>
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          </div>
        </nav>
      </Frame>
      <NewSagaDialog
        open={newSagaOpen}
        onOpenChange={setNewSagaOpen}
        onCreated={(saga) => {
          setNewSagaOpen(false);
          openSaga(saga);
        }}
      />
    </header>
  );
}

function initials(name?: string) {
  if (!name) return "·";
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}

function Chevron() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="var(--color-silver)" strokeWidth="1.4" aria-hidden="true">
      <path d="M2.5 4.5L6 8l3.5-3.5" />
    </svg>
  );
}
