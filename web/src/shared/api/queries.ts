import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "./client";
import type { Board, BoardStatus, Hero, HeroCharacter, Me, Quest, QuestPriority, QuestStatus, QuestTask, Saga, SagaOverview } from "./types";

// Server state lives in TanStack Query's cache (design §9.2). These hooks are the only place
// the UI talks to the API.

export const keys = {
  me: ["me"] as const,
  sagas: ["sagas"] as const,
  sagaOverview: ["sagas", "overview"] as const,
  board: (sagaId: string) => ["board", sagaId] as const,
  quest: (id: string) => ["quest", id] as const,
  hero: ["hero"] as const,
  tasks: (questId: string) => ["tasks", questId] as const,
};

// ── Accounts ───────────────────────────────────────────────────────────────

/** The signed-in member, or null when nobody is signed in. */
export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      try {
        return await api<Me>("GET", "/auth/me");
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: Infinity,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; password: string }) => api<Me>("POST", "/auth/login", input),
    onSuccess: (me) => queryClient.setQueryData(keys.me, me),
  });
}

/** FR-AUTH-09: choose a new password (required after an Operator reset). Keeps this session signed in. */
export function useChangePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) => api<Me>("POST", "/auth/change-password", input),
    onSuccess: (me) => queryClient.setQueryData(keys.me, me),
  });
}

/** Whether sign-up is open on this server (invite-only; closed if no code is configured). */
export function useRegistrationStatus() {
  return useQuery({
    queryKey: ["registration"],
    queryFn: () => api<{ open: boolean }>("GET", "/auth/registration"),
    staleTime: Infinity,
  });
}

export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; password: string; displayName: string; timeZone: string; inviteCode: string }) =>
      api<Me>("POST", "/auth/register", input),
    onSuccess: (me) => queryClient.setQueryData(keys.me, me),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>("POST", "/auth/logout"),
    onSuccess: () => {
      queryClient.clear();                     // forget everything cached for this member
      queryClient.setQueryData(keys.me, null);
    },
  });
}

// ── Sagas ──────────────────────────────────────────────────────────────────

export function useSagas() {
  return useQuery({ queryKey: keys.sagas, queryFn: () => api<Saga[]>("GET", "/sagas") });
}

export function useCreateSaga() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; key: string }) => api<Saga>("POST", "/sagas", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.sagas }),
  });
}

// ── Managing Sagas (FR-SAGA-03–05) ────────────────────────────────────────

export function useSagaOverview() {
  return useQuery({ queryKey: keys.sagaOverview, queryFn: () => api<SagaOverview[]>("GET", "/sagas/overview") });
}

/** After any change to a Saga, refresh the switcher list, the overview, and that Saga's board. */
function useSagaMutation<TInput extends { id: string }, TResult>(call: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: (_result, input) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.sagas }),   // also covers keys.sagaOverview
        queryClient.invalidateQueries({ queryKey: keys.board(input.id) }),
        queryClient.invalidateQueries({ queryKey: keys.hero }),     // completing a Saga earns XP
      ]),
  });
}

/** "Mark as completed" = archive (FR-SAGA-04). */
export const useCompleteSaga = () => useSagaMutation(({ id }: { id: string }) => api<Saga>("POST", `/sagas/${id}/archive`));
export const useRestoreSaga = () => useSagaMutation(({ id }: { id: string }) => api<Saga>("POST", `/sagas/${id}/restore`));
export const useRenameSaga = () =>
  useSagaMutation(({ id, name }: { id: string; name: string }) => api<Saga>("PATCH", `/sagas/${id}`, { name }));
/** Permanent; the API requires the Saga's name as confirmation (FR-SAGA-05). */
export const useDeleteSaga = () =>
  useSagaMutation(({ id, confirmName }: { id: string; confirmName: string }) => api<void>("DELETE", `/sagas/${id}`, { confirmName }));

// ── Board & Quests ─────────────────────────────────────────────────────────

export function useBoard(sagaId: string | undefined) {
  return useQuery({
    queryKey: keys.board(sagaId ?? "none"),
    queryFn: () => api<Board>("GET", `/sagas/${sagaId}/board`),
    enabled: sagaId !== undefined,
  });
}

export function useQuest(id: string | null) {
  return useQuery({
    queryKey: keys.quest(id ?? "none"),
    queryFn: () => api<Quest>("GET", `/quests/${id}`),
    enabled: id !== null,
  });
}

export function useCreateQuest(sagaId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { title: string; status: BoardStatus }) => api<Quest>("POST", `/sagas/${sagaId}/quests`, input),
    onSuccess: (quest) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.board(sagaId) }),
        // A Quest added straight into Urd counts as finished.
        quest.status === "urd" ? queryClient.invalidateQueries({ queryKey: keys.hero }) : undefined,
      ]),
  });
}

export type QuestPatch = Partial<{
  title: string;
  description: string | null;
  priority: QuestPriority;
  dueDate: string | null;
}>;

export function useUpdateQuest(sagaId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: QuestPatch }) => api<Quest>("PATCH", `/quests/${id}`, patch),
    onSuccess: (quest) => {
      queryClient.setQueryData(keys.quest(quest.id), quest);
      return queryClient.invalidateQueries({ queryKey: keys.board(sagaId) });
    },
  });
}

export function useDeleteQuest(sagaId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>("DELETE", `/quests/${id}`),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.board(sagaId) }),
        queryClient.invalidateQueries({ queryKey: keys.hero }),
      ]),
  });
}

export type MoveInput = { id: string; toStatus: QuestStatus; aboveId: string | null; belowId: string | null };

export function useMoveQuest(sagaId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: MoveInput) => api<Quest>("POST", `/quests/${id}/move`, body),
    // Moves of the same card from this tab run one after another, so a tab never races itself (design §7.8).
    scope: { id: `move:${sagaId}` },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.board(sagaId) }),
        queryClient.invalidateQueries({ queryKey: keys.hero }),     // a Quest reaching (or leaving) Urd changes XP
      ]),
  });
}

// ── Hero (FR-HERO-01) ──────────────────────────────────────────────────────

/** The member's hero: level, rank and totals. Refreshed whenever a Quest moves or a Saga changes. */
export function useHero() {
  return useQuery({ queryKey: keys.hero, queryFn: () => api<Hero>("GET", "/hero") });
}

/** Pick which hero to play; the level and totals carry over. */
export function useChooseHero() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (character: HeroCharacter) => api<Hero>("PUT", "/hero/character", { character }),
    onSuccess: (hero) => queryClient.setQueryData(keys.hero, hero),
  });
}

// ── Tasks (FR-QUEST-06) ────────────────────────────────────────────────────

/** A Quest's checklist, in order. */
export function useTasks(questId: string) {
  return useQuery({ queryKey: keys.tasks(questId), queryFn: () => api<QuestTask[]>("GET", `/quests/${questId}/tasks`) });
}

/**
 * Shared plumbing for Task changes: optional optimistic update of the list, roll back on error,
 * then refresh the list and the board (whose cards show "2/5").
 */
function useTaskMutation<TInput, TResult>(
  questId: string,
  sagaId: string,
  call: (input: TInput) => Promise<TResult>,
  optimistic?: (tasks: QuestTask[], input: TInput) => QuestTask[],
) {
  const queryClient = useQueryClient();
  const key = keys.tasks(questId);
  return useMutation({
    mutationFn: call,
    onMutate: async (input: TInput) => {
      if (!optimistic) return { previous: undefined };
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<QuestTask[]>(key);
      if (previous) queryClient.setQueryData(key, optimistic(previous, input));
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: keys.board(sagaId) }),
      ]),
  });
}

export const useAddTask = (questId: string, sagaId: string) =>
  useTaskMutation(questId, sagaId, (title: string) => api<QuestTask>("POST", `/quests/${questId}/tasks`, { title }));

/** Rename and/or check. Updates the list at once so the checkbox feels instant. */
export const useUpdateTask = (questId: string, sagaId: string) =>
  useTaskMutation(
    questId,
    sagaId,
    ({ id, ...patch }: { id: string; title?: string; isDone?: boolean }) => api<QuestTask>("PATCH", `/tasks/${id}`, patch),
    (tasks, { id, ...patch }) => tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
  );

export const useDeleteTask = (questId: string, sagaId: string) =>
  useTaskMutation(
    questId,
    sagaId,
    (id: string) => api<void>("DELETE", `/tasks/${id}`),
    (tasks, id) => tasks.filter((t) => t.id !== id),
  );

/** Reorder: `order` is the whole list as it should look afterwards; the server gets the neighbours. */
export const useMoveTask = (questId: string, sagaId: string) =>
  useTaskMutation(
    questId,
    sagaId,
    ({ id, aboveId, belowId }: { id: string; aboveId: string | null; belowId: string | null; order: QuestTask[] }) =>
      api<QuestTask>("POST", `/tasks/${id}/move`, { aboveId, belowId }),
    (_tasks, { order }) => order,
  );
