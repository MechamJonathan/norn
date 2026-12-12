import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useSagas } from "../../shared/api/queries";
import { NewSagaDialog } from "./NewSagaDialog";
import styles from "./SagaNav.module.css";

/**
 * The member's active Sagas, listed in the tool bar under Quest Board (FR-SAGA-02).
 * One click opens a Saga's board; "+ New Saga" creates one and opens it.
 */
export function SagaNav() {
  const sagas = useSagas();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <>
      <ul className={styles.list} aria-label="Sagas">
        {sagas.data?.map((saga) => {
          const current = pathname.startsWith(`/s/${saga.key}/`);
          return (
            <li key={saga.id}>
              <Link
                to={`/s/${saga.key}/board`}
                className={`${styles.saga} ${current ? styles.current : ""}`}
                aria-current={current ? "page" : undefined}
              >
                <span className={styles.key}>{saga.key}</span>{" "}
                <span className={styles.name}>{saga.name}</span>
              </Link>
            </li>
          );
        })}
        <li>
          <button type="button" className={styles.add} onClick={() => setDialogOpen(true)}>
            + New Saga
          </button>
        </li>
      </ul>
      <NewSagaDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onCreated={(saga) => {
          setDialogOpen(false);
          navigate(`/s/${saga.key}/board`);
        }}
      />
    </>
  );
}
