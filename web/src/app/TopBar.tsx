import * as Menu from "@radix-ui/react-dropdown-menu";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useLogout, useMe, useSagas } from "../shared/api/queries";
import type { Saga } from "../shared/api/types";
import { Frame } from "../shared/ui/Frame";
import { NewSagaDialog } from "../features/sagas/NewSagaDialog";
import { rememberSaga } from "../features/sagas/lastSaga";
import { type Slide, useSlideIn } from "../shared/ui/slideIn";
import styles from "./TopBar.module.css";

const ARROWS_USED_KEY = "norn:viewArrowsUsed";

/** Whether to draw attention to the arrows: until they've been used once in this browser. */
function arrowsNeverUsed() {
  try {
    return localStorage.getItem(ARROWS_USED_KEY) !== "1";
  } catch {
    return false;
  }
}

function rememberArrowsUsed() {
  try {
    localStorage.setItem(ARROWS_USED_KEY, "1");
  } catch {
    // Not remembered; the hint shows again next time.
  }
}

/** A Saga's two views. The arrows around the centre title switch between them. */
const SAGA_VIEWS = [
  { name: "Board", path: "board" },
  { name: "Backlog", path: "backlog" },
] as const;

/** The framed top bar from the design board: logo, Saga switcher, tabs, account. */
/** `section` is the name shown in the centre, e.g. "Board", "Backlog" or "Sagas". */
export function TopBar({ currentSaga, section = "Board" }: { currentSaga?: Saga; section?: string }) {
  const sagas = useSagas();
  const me = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const [newSagaOpen, setNewSagaOpen] = useState(false);
  const [beckon] = useState(arrowsNeverUsed);
  const slideIn = useSlideIn();

  const view = SAGA_VIEWS.findIndex((v) => v.name === section);
  const isSagaView = view >= 0;

  function openSaga(saga: Saga) {
    rememberSaga(saga.key);
    navigate(`/s/${saga.key}/${isSagaView ? SAGA_VIEWS[view]!.path : "board"}`);   // stay on the same view
  }

  /**
   * The arrow links to the previous / next view of this Saga (with two views, both go to the other one).
   * Hovering shows where it goes. Until the arrows have been used once, ▷ nudges outward a few times,
   * naming its view, so it's noticed. The new view slides in from the arrow's side.
   */
  function arrow(step: -1 | 1, glyph: string) {
    if (!currentSaga || !isSagaView) return <span className={styles.tabArrow} aria-hidden="true">{glyph}</span>;
    const target = SAGA_VIEWS[(view + step + SAGA_VIEWS.length) % SAGA_VIEWS.length]!;
    const side = step === 1 ? styles.next : styles.prev;
    return (
      <Link
        to={`/s/${currentSaga.key}/${target.path}`}
        state={{ slide: step === 1 ? "fromRight" : "fromLeft" } satisfies { slide: Slide }}
        className={`${styles.tabArrow} ${styles.tabLink} ${side} ${beckon && step === 1 ? styles.beckon : ""}`}
        aria-label={target.name}
        onClick={rememberArrowsUsed}
      >
        <span className={styles.tabGlyph} aria-hidden="true">{glyph}</span>
        <span className={styles.tabHint} aria-hidden="true">{target.name}</span>
      </Link>
    );
  }

  return (
    <header className={styles.header}>
      <Frame>
        <nav className={styles.bar} aria-label="Main">
          <div className={styles.left}>
            {/* The Saga switcher belongs to the board; managing Sagas is its own tool in the tool bar. */}
            {isSagaView && (
              <Menu.Root>
                <Menu.Trigger className={styles.sagaButton} aria-label="Switch Saga">
                  {currentSaga ? (
                    <>
                      <span className={styles.key}>{currentSaga.key}</span>
                      <span className={styles.sagaName} title={currentSaga.name}>{currentSaga.name}</span>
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
            )}
          </div>

          <div className={styles.tabs}>
            {arrow(-1, "◁")}
            <span className={`${styles.activeTab} ${slideIn}`} aria-current="page">{section}</span>
            {arrow(1, "▷")}
          </div>

          <div className={styles.right}>
            <Menu.Root>
              <Menu.Trigger className={styles.account} aria-label={`Account: ${me.data?.displayName ?? ""}`}>
                <span className={styles.initials}><span>{initials(me.data?.displayName)}</span></span>
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content className={styles.menu} align="end" sideOffset={6}>
                  <Menu.Label className={styles.menuLabel}>{me.data?.email}</Menu.Label>
                  <Menu.Item className={styles.menuItem} onSelect={() => navigate("/settings")}>Settings</Menu.Item>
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
