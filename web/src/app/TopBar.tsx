import * as Menu from "@radix-ui/react-dropdown-menu";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useLogout, useMe, useSagas } from "../shared/api/queries";
import type { Saga } from "../shared/api/types";
import { Frame } from "../shared/ui/Frame";
import { Logo } from "../shared/ui/Logo";
import { NewSagaDialog } from "../features/sagas/NewSagaDialog";
import { rememberSaga } from "../features/sagas/lastSaga";
import styles from "./TopBar.module.css";

/** The framed top bar from the design board: logo, Saga switcher, tabs, account. */
export function TopBar({ currentSaga }: { currentSaga?: Saga }) {
  const sagas = useSagas();
  const me = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const [newSagaOpen, setNewSagaOpen] = useState(false);

  function openSaga(saga: Saga) {
    rememberSaga(saga.key);
    navigate(`/s/${saga.key}/board`);
  }

  return (
    <header className={styles.header}>
      <Frame variant="ornate" knots={false}>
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
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          </div>

          {/* Category tabs, compass-style: the current one large and glowing between arrows. */}
          <div className={styles.tabs}>
            <button type="button" className={styles.tab} disabled title="Today — coming soon">Today</button>
            <span className={styles.activeGroup}>
              <TabArrow direction="left" />
              <span className={styles.activeTab} aria-current="page">Board</span>
              <TabArrow direction="right" />
            </span>
            <button type="button" className={styles.tab} disabled title="Backlog — coming soon">Backlog</button>
          </div>

          <div className={styles.right}>
            <Menu.Root>
              <Menu.Trigger className={styles.account} aria-label={`Account: ${me.data?.displayName ?? ""}`}>
                <span className={styles.initials}><span>{initials(me.data?.displayName)}</span></span>
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content className={styles.menu} align="end" sideOffset={6}>
                  <Menu.Label className={styles.menuLabel}>{me.data?.email}</Menu.Label>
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
      <CompassStar />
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

/** Outlined triangle beside the active tab. */
function TabArrow({ direction }: { direction: "left" | "right" }) {
  return (
    <svg className={styles.tabArrow} width="12" height="14" viewBox="0 0 12 14" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
      <path d={direction === "left" ? "M10 1.5L2.5 7 10 12.5Z" : "M2 1.5L9.5 7 2 12.5Z"} />
    </svg>
  );
}

/** Original four-point star that sits on the top bar's lower edge, under the active tab. */
function CompassStar() {
  return (
    <svg className={styles.star} width="46" height="46" viewBox="0 0 46 46" aria-hidden="true">
      <path d="M23 1 L26 20 L45 23 L26 26 L23 45 L20 26 L1 23 L20 20 Z" fill="var(--color-abyss)" stroke="var(--color-silver-line)" strokeWidth="1.1" />
      <path d="M23 8 L24.6 21.4 L38 23 L24.6 24.6 L23 38 L21.4 24.6 L8 23 L21.4 21.4 Z" fill="var(--color-bone)" opacity="0.85" />
      <circle cx="23" cy="23" r="2.4" fill="var(--color-abyss)" stroke="var(--color-white)" strokeWidth="1" />
    </svg>
  );
}

function Chevron() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="var(--color-silver)" strokeWidth="1.4" aria-hidden="true">
      <path d="M2.5 4.5L6 8l3.5-3.5" />
    </svg>
  );
}
