import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, useSearchParams } from "react-router";
import { ChangePasswordPage } from "../features/auth/ChangePasswordPage";
import { LoginPage } from "../features/auth/LoginPage";
import { RegisterPage } from "../features/auth/RegisterPage";
import { BacklogPage } from "../features/backlog/BacklogPage";
import { BoardPage } from "../features/board/BoardPage";
import { HeroPage } from "../features/hero/HeroPage";
import { HomePage } from "../features/sagas/HomePage";
import { ManageSagasPage } from "../features/sagas/ManageSagasPage";
import { SettingsPage } from "../features/settings/SettingsPage";
import { TodayPage } from "../features/today/TodayPage";
import { AppShell } from "./AppShell";
import { ApiError } from "../shared/api/client";
import { keys, useMe } from "../shared/api/queries";
import { NoticesProvider } from "../shared/ui/notices";

/** Any 401 means the session ended: forget who we were, and the route guard sends us to /login. */
function onUnauthorized(error: unknown) {
  if (error instanceof ApiError && error.status === 401) queryClient.setQueryData(keys.me, null);
}

// oxlint-disable-next-line react/only-export-components
export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: onUnauthorized }),
  mutationCache: new MutationCache({ onError: onUnauthorized }),
  defaultOptions: {
    queries: {
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <NoticesProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </NoticesProvider>
    </QueryClientProvider>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicOnly />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>
      <Route element={<RequireAuth />}>
        <Route path="/change-password" element={<ChangePasswordPage />} />
        {/* Every signed-in page sits next to the tool bar. New tools add their routes here (and in tools.tsx). */}
        <Route element={<AppShell />}>
          <Route path="/" element={<HomePage opens="today" />} />
          <Route path="/board" element={<HomePage opens="board" />} />
          <Route path="/today" element={<TodayPage />} />
          <Route path="/s/:sagaKey/board" element={<BoardPage />} />
          <Route path="/s/:sagaKey/backlog" element={<BacklogPage />} />
          <Route path="/sagas" element={<ManageSagasPage />} />
          <Route path="/hero" element={<HeroPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

/** FR-AUTH-04: every page with data needs a session; afterwards, return to where you were. */
function RequireAuth() {
  const me = useMe();
  const location = useLocation();
  if (me.isPending) return null;
  if (!me.data) {
    const returnTo = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?returnTo=${returnTo}`} replace />;
  }
  // FR-AUTH-09: after an Operator reset, choose a new password before anything else.
  if (me.data.mustChangePassword && location.pathname !== "/change-password") {
    const returnTo = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/change-password?returnTo=${returnTo}`} replace />;
  }
  return <Outlet />;
}

/** Signed-in members skip the login and register pages. Signing in lands here too: back to the page they wanted (FR-AUTH-04). */
function PublicOnly() {
  const me = useMe();
  const [params] = useSearchParams();
  if (me.isPending) return null;
  return me.data ? <Navigate to={safeReturnTo(params.get("returnTo"))} replace /> : <Outlet />;
}

/** Only follow same-site paths, never an absolute URL someone put in the link. */
function safeReturnTo(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}
