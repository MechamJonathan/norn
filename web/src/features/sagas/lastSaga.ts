// FR-SAGA-02: Norn reopens the Saga used last. Kept in this browser's local storage.
const STORAGE_KEY = "norn:lastSaga";

export function lastSagaKey(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function rememberSaga(key: string) {
  try {
    localStorage.setItem(STORAGE_KEY, key);
  } catch {
    // Private browsing can block storage; remembering is a nicety, not a requirement.
  }
}
