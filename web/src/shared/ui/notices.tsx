import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import styles from "./notices.module.css";

type Notice = { id: number; tone: "info" | "warning" | "error"; title: string; body?: string };
type NoticesApi = { notify: (notice: Omit<Notice, "id">) => void };

const NoticesContext = createContext<NoticesApi>({ notify: () => {} });

/** Bottom-right notices from the design board's States sheet, announced to screen readers. */
export function NoticesProvider({ children }: { children: ReactNode }) {
  const [notices, setNotices] = useState<Notice[]>([]);

  const notify = useCallback((notice: Omit<Notice, "id">) => {
    const id = Date.now() + Math.random();
    setNotices((current) => [...current.slice(-2), { ...notice, id }]);
    setTimeout(() => setNotices((current) => current.filter((n) => n.id !== id)), 6000);
  }, []);

  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <NoticesContext.Provider value={value}>
      {children}
      <div className={styles.stack} aria-live="polite">
        {notices.map((n) => (
          <div key={n.id} data-surface="paper" className={`${styles.notice} ${styles[n.tone]}`} role={n.tone === "info" ? "status" : "alert"}>
            <strong className={styles.title}>{n.title}</strong>
            {n.body && <span className={styles.body}>{n.body}</span>}
          </div>
        ))}
      </div>
    </NoticesContext.Provider>
  );
}

// oxlint-disable-next-line react/only-export-components
export const useNotices = () => useContext(NoticesContext);
