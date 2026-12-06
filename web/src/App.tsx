import { HealthRow } from "./features/health/HealthRow";
import { useHealth } from "./features/health/useHealth";
import { Frame } from "./shared/ui/Frame";
import { Logo } from "./shared/ui/Logo";
import { Rune } from "./shared/ui/Rune";
import { RUNES } from "./shared/ui/runes";
import styles from "./App.module.css";

const COLUMNS = [
  { name: "Skuld", plain: "To do", rune: RUNES.skuld },
  { name: "Verdandi", plain: "In progress", rune: RUNES.verdandi },
  { name: "Urd", plain: "Done", rune: RUNES.urd },
];

export default function App() {
  const api = useHealth("/api/v1/health/live");
  const database = useHealth("/api/v1/health/ready");

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Frame>
          <div className={styles.bar}>
            <Logo />
            <span className={styles.wordmark}>Norn</span>
          </div>
        </Frame>
      </header>

      <main className={styles.main}>
        <h1 className={styles.title}>Hello, Norn</h1>
        <p className={styles.lead}>The walking skeleton is alive: browser, web app, API, and database, all connected.</p>

        <Frame knots className={styles.statusFrame}>
          <section aria-labelledby="status-title" className={styles.status}>
            <h2 id="status-title" className={styles.statusTitle}>System status</h2>
            <dl className={styles.list}>
              <HealthRow name="API" state={api} />
              <HealthRow name="Database" state={database} />
            </dl>
          </section>
        </Frame>

        <div className={styles.columns}>
          {COLUMNS.map((column) => (
            <Frame key={column.name} color="var(--color-line)">
              <section className={styles.column} aria-label={`${column.name}, ${column.plain}`}>
                <Rune glyph={column.rune} size={56} color="var(--color-line)" style={{ position: "absolute", right: 14, top: 6 }} />
                <h2 className={styles.columnName}>{column.name}</h2>
                <p className={styles.columnPlain}>{column.plain}</p>
                <p className={styles.soon}>Quests arrive in M1.</p>
              </section>
            </Frame>
          ))}
        </div>
      </main>
    </div>
  );
}
