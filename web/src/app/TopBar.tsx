import * as Menu from "@radix-ui/react-dropdown-menu";
import { useNavigate } from "react-router";
import { useLogout, useMe } from "../shared/api/queries";
import type { Saga } from "../shared/api/types";
import { Frame } from "../shared/ui/Frame";
import styles from "./TopBar.module.css";

/** The framed top bar: the current Saga, the section name, and the account menu. Tools and Sagas live in the tool bar. */
/** `section` is the name shown in the centre, e.g. "Board" or "Sagas". */
export function TopBar({ currentSaga, section = "Board" }: { currentSaga?: Saga; section?: string }) {
  const me = useMe();
  const logout = useLogout();
  const navigate = useNavigate();

  return (
    <header className={styles.header}>
      <Frame>
        <nav className={styles.bar} aria-label="Main">
          <div className={styles.left}>
            {currentSaga && (
              <span className={styles.saga}>
                <span className={styles.key}>{currentSaga.key}</span>
                <span>{currentSaga.name}</span>
              </span>
            )}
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
    </header>
  );
}

function initials(name?: string) {
  if (!name) return "·";
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}
