import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router";
import { NoticesProvider } from "../shared/ui/notices";

/** Renders a component with the same providers the app uses, but a fresh cache and an in-memory router. */
export function renderWithApp(ui: ReactElement, { route = "/" }: { route?: string } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <NoticesProvider>
        <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
      </NoticesProvider>
    </QueryClientProvider>,
  );
}
