import { type QueryClient, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "./client";
import type {
  HeroCharacter, Me, Quest, QuestPatch, QuestStatus, QuestTask, StaleQuestProblem,
} from "./types";

// Server state lives in TanStack Query's cache (design §9.2). These hooks are the only place
// the UI talks to the API.

export const keys = {
  me: ["me"] as const,
  sagas: ["sagas"] as const,
  sagaOverview: ["sagas", "overview"] as const,
  board: (sagaId: string) => ["board", sagaId] as const,
  // Starts with the board's key, so refreshing a Saga's board refreshes its backlog too.
  backlog: (sagaId: string) => ["board", sagaId, "backlog"] as const,
  quest: (id: string) => ["quest", id] as const,
  // Starts with the Quest's key, so refreshing a Quest refreshes its log too.
  questLog: (id: string) => ["quest", id, "log"] as const,
  today: ["today"] as const,
  hero: ["hero"] as const,
  tasks: (questId: string) => ["tasks", questId] as const,
};

// ── Quest versions (design §6.4, §7.8) ─────────────────────────────────────
//
// Every change to a Quest says which version it's based on. This remembers the newest version this tab
// has seen for each Quest, from boards, Quests, and the answers to its own changes. A queued second
// move of the same card then sends the version its first move produced, so a tab never conflicts with itself.

const seenVersions = new WeakMap<QueryClient, Map<string, string>>();

function versionsIn(queryClient: QueryClient) {
  let versions = seenVersions.get(queryClient);
  if (!versions) seenVersions.set(queryClient, (versions = new Map()));
  return versions;
}

function rememberVersion(queryClient: QueryClient, quest: { id?: string; version?: string } | undefined) {
  if (quest?.id && quest.version) versionsIn(queryClient).set(quest.id, quest.version);
}

function versionOf(queryClient: QueryClient, id: string, fallback: string) {
  return versionsIn(queryClient).get(id) ?? fallback;
}

/** After a change to a Saga's Quests, refresh everywhere its cards show: its board and backlog, and the Today view. */
function refreshCards(queryClient: QueryClient, sagaId?: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: sagaId ? keys.board(sagaId) : ["board"] }),   // no ID: any Saga's
    queryClient.invalidateQueries({ queryKey: keys.today }),
  ]);
}

// ── Accounts ───────────────────────────────────────────────────────────────

/** The signed-in member, or null when nobody is signed in. */
export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      try {
        return await api("GET", "/auth/me");
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: Infinity,
  });
}

/** Which extras to show (FR-AUTH-06). They're on unless the member has switched them off. */
export function useExtras() {
  const { data } = useMe();
  return {
    progressBar: data?.showProgressBar !== false,
    questComplete: data?.showQuestComplete !== false,
    hero: data?.showHero !== false,
  };
}

export type SettingsPatch = Partial<Pick<Me, "displayName" | "timeZone" | "showProgressBar" | "showQuestComplete" | "showHero">>;

/**
 * Change your settings (FR-AUTH-06). Shown at once and undone if saving fails. Changes are sent one at a time, and
 * only the last answer is used, so flipping two switches quickly doesn't flicker.
 */
export function useUpdateSettings() {
  const queryClient = useQueryClient();
  const mutationKey = ["settings"];
  return useMutation({
    mutationKey,
    scope: { id: "settings" },
    mutationFn: (patch: SettingsPatch) => api("PATCH", "/auth/me", { body: patch }),
    onMutate: ({ displayName: _name, timeZone: _zone, ...switches }) => {
      // Only the switches: the name and time zone may still be refused, and their form shows them anyway.
      queryClient.setQueryData<Me | null>(keys.me, (me) => me && { ...me, ...switches });
    },
    onSuccess: (me, patch) => {
      if (queryClient.isMutating({ mutationKey }) === 1) queryClient.setQueryData(keys.me, me);
      return patch.timeZone ? refreshCards(queryClient) : undefined;   // "today" and "overdue" may have moved
    },
    onError: () => queryClient.invalidateQueries({ queryKey: keys.me }),
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; password: string }) => api("POST", "/auth/login", { body: input }),
    onSuccess: (me) => queryClient.setQueryData(keys.me, me),
  });
}

/** FR-AUTH-09: choose a new password (required after an Operator reset). Keeps this session signed in. */
export function useChangePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) => api("POST", "/auth/change-password", { body: input }),
    onSuccess: (me) => queryClient.setQueryData(keys.me, me),
  });
}

/** Whether sign-up is open on this server (invite-only; closed if no code is configured). */
export function useRegistrationStatus() {
  return useQuery({
    queryKey: ["registration"],
    queryFn: () => api("GET", "/auth/registration"),
    staleTime: Infinity,
  });
}

export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; password: string; displayName: string; timeZone: string; inviteCode: string }) =>
      api("POST", "/auth/register", { body: input }),
    onSuccess: (me) => queryClient.setQueryData(keys.me, me),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api("POST", "/auth/logout"),
    onSuccess: () => {
      queryClient.clear();                     // forget everything cached for this member
      queryClient.setQueryData(keys.me, null);
    },
  });
}

// ── Sagas ──────────────────────────────────────────────────────────────────

export function useSagas() {
  return useQuery({ queryKey: keys.sagas, queryFn: () => api("GET", "/sagas") });
}

export function useCreateSaga() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; key: string }) => api("POST", "/sagas", { body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.sagas }),
  });
}

// ── Managing Sagas (FR-SAGA-03–05) ────────────────────────────────────────

export function useSagaOverview() {
  return useQuery({ queryKey: keys.sagaOverview, queryFn: () => api("GET", "/sagas/overview") });
}

/** After any change to a Saga, refresh the switcher list, the overview, and that Saga's board. */
function useSagaMutation<TInput extends { id: string }, TResult>(call: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: (_result, input) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.sagas }),   // also covers keys.sagaOverview
        refreshCards(queryClient, input.id),
        queryClient.invalidateQueries({ queryKey: keys.hero }),     // completing a Saga earns XP
      ]),
  });
}

/** "Mark as completed" = archive (FR-SAGA-04). */
export const useCompleteSaga = () => useSagaMutation(({ id }: { id: string }) => api("POST", "/sagas/{id}/archive", { path: { id } }));
export const useRestoreSaga = () => useSagaMutation(({ id }: { id: string }) => api("POST", "/sagas/{id}/restore", { path: { id } }));
export const useRenameSaga = () =>
  useSagaMutation(({ id, name }: { id: string; name: string }) => api("PATCH", "/sagas/{id}", { path: { id }, body: { name } }));
/** Permanent; the API requires the Saga's name as confirmation (FR-SAGA-05). */
export const useDeleteSaga = () =>
  useSagaMutation(({ id, confirmName }: { id: string; confirmName: string }) =>
    api("DELETE", "/sagas/{id}", { path: { id }, body: { confirmName } }));

// ── Board & Quests ─────────────────────────────────────────────────────────

/** A Saga's board. Also used to find neighbours when a backlog Quest is committed (FR-BACKLOG-03). */
export function boardQuery(queryClient: QueryClient, sagaId: string) {
  return {
    queryKey: keys.board(sagaId),
    queryFn: async () => {
      const board = await api("GET", "/sagas/{sagaId}/board", { path: { sagaId } });
      for (const column of board.columns) for (const card of column.quests) rememberVersion(queryClient, card);
      return board;
    },
  };
}

/** A Saga's backlog. Also used to find neighbours when a board Quest is sent back (FR-BACKLOG-04). */
export function backlogQuery(queryClient: QueryClient, sagaId: string) {
  return {
    queryKey: keys.backlog(sagaId),
    queryFn: async () => {
      const backlog = await api("GET", "/sagas/{sagaId}/backlog", { path: { sagaId } });
      for (const card of backlog.quests) rememberVersion(queryClient, card);
      return backlog;
    },
  };
}

export function useBoard(sagaId: string | undefined) {
  const queryClient = useQueryClient();
  return useQuery({
    ...boardQuery(queryClient, sagaId ?? "none"),
    enabled: sagaId !== undefined,
    refetchOnWindowFocus: true,   // narrows the window in which a tab is out of date (design §7.8)
  });
}

export function useBacklog(sagaId: string | undefined) {
  const queryClient = useQueryClient();
  return useQuery({
    ...backlogQuery(queryClient, sagaId ?? "none"),
    enabled: sagaId !== undefined,
    refetchOnWindowFocus: true,
  });
}

export function useQuest(id: string | null) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: keys.quest(id ?? "none"),
    queryFn: async () => {
      const quest = await api("GET", "/quests/{id}", { path: { id: id! } });   // only runs when there's an ID (enabled)
      rememberVersion(queryClient, quest);
      return quest;
    },
    enabled: id !== null,
  });
}

/**
 * After a 409/412 on a Quest: show what it looks like now. A 412 carries the current Quest; otherwise
 * (or if it was deleted) refetch.
 */
function catchUp(queryClient: QueryClient, sagaId: string, id: string, error: unknown) {
  const current = error instanceof ApiError ? (error.body as Partial<StaleQuestProblem>).quest : undefined;
  if (current) {
    rememberVersion(queryClient, current);
    queryClient.setQueryData(keys.quest(id), current);
  } else {
    void queryClient.invalidateQueries({ queryKey: keys.quest(id) });
  }
  return refreshCards(queryClient, sagaId);
}

export function useCreateQuest(sagaId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { title: string; status: QuestStatus }) =>
      api("POST", "/sagas/{sagaId}/quests", { path: { sagaId }, body: input }),
    onSuccess: (quest) =>
      Promise.all([
        refreshCards(queryClient, quest.sagaId),   // not `sagaId`: Quick add can switch Sagas while this one is saving
        // A Quest added straight into Urd counts as finished.
        quest.status === "urd" ? queryClient.invalidateQueries({ queryKey: keys.hero }) : undefined,
      ]),
  });
}

export type { QuestPatch };

/** Edit a Quest's fields. `version` is the one the form was showing; a newer one on the server means 412. */
export function useUpdateQuest(sagaId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version, patch }: { id: string; version: string; patch: QuestPatch }) =>
      api("PATCH", "/quests/{id}", { path: { id }, body: patch, ifMatch: version }),
    onSuccess: (quest) => {
      rememberVersion(queryClient, quest);
      queryClient.setQueryData(keys.quest(quest.id), quest);
      return Promise.all([
        refreshCards(queryClient, sagaId),
        queryClient.invalidateQueries({ queryKey: keys.questLog(quest.id) }),
      ]);
    },
    onError: (error, { id }) => (error instanceof ApiError && error.isConflict ? catchUp(queryClient, sagaId, id, error) : undefined),
  });
}

export function useDeleteQuest(sagaId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: string }) =>
      api("DELETE", "/quests/{id}", { path: { id }, ifMatch: version }),
    onSuccess: () =>
      Promise.all([
        refreshCards(queryClient, sagaId),
        queryClient.invalidateQueries({ queryKey: keys.hero }),
      ]),
    onError: (error, { id }) => (error instanceof ApiError && error.isConflict ? catchUp(queryClient, sagaId, id, error) : undefined),
  });
}

export type MoveInput = { id: string; version: string; toStatus: QuestStatus; aboveId: string | null; belowId: string | null };

/** How every move works, whichever view it's made from. No `sagaId`: moves of Quests from any Saga. */
function moveOptions(queryClient: QueryClient, sagaId?: string) {
  return {
    // Sends the newest version this tab knows: the view's, or the one an earlier move of the same card returned.
    mutationFn: ({ id, version, ...body }: MoveInput) =>
      api("POST", "/quests/{id}/move", { path: { id }, body, ifMatch: versionOf(queryClient, id, version) }),
    onSuccess: (quest: Quest) => rememberVersion(queryClient, quest),
    // This tab's moves run one after another, so a second move of the same card waits for the first
    // one's new version instead of racing it (design §7.8).
    scope: { id: `move:${sagaId ?? "today"}` },
    onSettled: (_quest: Quest | undefined, _error: Error | null, { id }: MoveInput) =>
      Promise.all([
        refreshCards(queryClient, sagaId),
        queryClient.invalidateQueries({ queryKey: keys.questLog(id) }),
        queryClient.invalidateQueries({ queryKey: keys.hero }),     // a Quest reaching (or leaving) Urd changes XP
      ]),
  };
}

export const useMoveQuest = (sagaId: string) => useMutation(moveOptions(useQueryClient(), sagaId));

// ── Today (FR-TODAY-01–03) ─────────────────────────────────────────────────

/**
 * What needs the member today, across their Sagas. The server decides what "today" is (design §10.1), so an open
 * page asks again every few minutes: that way it also turns over soon after midnight.
 */
export function useToday() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: keys.today,
    queryFn: async () => {
      const today = await api("GET", "/today");
      for (const item of [...today.overdue, ...today.dueToday, ...today.inProgress]) rememberVersion(queryClient, item.quest);
      return today;
    },
    refetchOnWindowFocus: true,
    refetchInterval: 5 * 60_000,
  });
}

/** Moving a Quest from the Today view, where it can belong to any Saga (FR-TODAY-03). */
export const useMoveFromToday = () => useMutation(moveOptions(useQueryClient()));

// ── Hero (FR-HERO-01) ──────────────────────────────────────────────────────

/** The member's hero: level, rank and totals. Refreshed whenever a Quest moves or a Saga changes. */
export function useHero() {
  return useQuery({ queryKey: keys.hero, queryFn: () => api("GET", "/hero") });
}

/** Pick which hero to play; the level and totals carry over. */
export function useChooseHero() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (character: HeroCharacter) => api("PUT", "/hero/character", { body: { character } }),
    onSuccess: (hero) => queryClient.setQueryData(keys.hero, hero),
  });
}

// ── Tasks (FR-QUEST-06) ────────────────────────────────────────────────────

/** A Quest's checklist, in order. */
export function useTasks(questId: string) {
  return useQuery({ queryKey: keys.tasks(questId), queryFn: () => api("GET", "/quests/{questId}/tasks", { path: { questId } }) });
}

/**
 * Shared plumbing for Task changes: optional optimistic update of the list, roll back on error,
 * then refresh the list and the board (whose cards show "2/5"). A tab's changes to one Quest's Tasks
 * are sent one at a time, and the refresh waits for the last of them, so quick clicks don't flicker.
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
    mutationKey: key,
    scope: { id: `tasks:${questId}` },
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
      queryClient.isMutating({ mutationKey: key }) > 1   // another change is still on its way: refresh after it
        ? undefined
        : Promise.all([
            queryClient.invalidateQueries({ queryKey: key }),
            refreshCards(queryClient, sagaId),
            queryClient.invalidateQueries({ queryKey: keys.questLog(questId) }),
          ]),
  });
}

export const useAddTask = (questId: string, sagaId: string) =>
  useTaskMutation(questId, sagaId, (title: string) =>
    api("POST", "/quests/{questId}/tasks", { path: { questId }, body: { title } }));

/** Rename and/or check. Updates the list at once so the checkbox feels instant. */
export const useUpdateTask = (questId: string, sagaId: string) =>
  useTaskMutation(
    questId,
    sagaId,
    ({ id, ...patch }: { id: string; title?: string; isDone?: boolean }) =>
      api("PATCH", "/tasks/{id}", { path: { id }, body: patch }),
    (tasks, { id, ...patch }) => tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
  );

export const useDeleteTask = (questId: string, sagaId: string) =>
  useTaskMutation(
    questId,
    sagaId,
    (id: string) => api("DELETE", "/tasks/{id}", { path: { id } }),
    (tasks, id) => tasks.filter((t) => t.id !== id),
  );

/** Reorder: `order` is the whole list as it should look afterwards; the server gets the neighbours. */
export const useMoveTask = (questId: string, sagaId: string) =>
  useTaskMutation(
    questId,
    sagaId,
    ({ id, aboveId, belowId }: { id: string; aboveId: string | null; belowId: string | null; order: QuestTask[] }) =>
      api("POST", "/tasks/{id}/move", { path: { id }, body: { aboveId, belowId } }),
    (_tasks, { order }) => order,
  );

// ── Quest Log (FR-QUEST-13) ────────────────────────────────────────────────

/** A Quest's log, newest first, 50 entries a page; `fetchNextPage` loads older ones. */
export function useQuestLog(questId: string) {
  return useInfiniteQuery({
    queryKey: keys.questLog(questId),
    queryFn: ({ pageParam }) => api("GET", "/quests/{questId}/log", { path: { questId }, query: { before: pageParam ?? undefined } }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.hasMore ? (last.entries.at(-1)?.id ?? null) : null),
  });
}

function useNoteMutation<TInput, TResult>(questId: string, call: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.questLog(questId) }),
        refreshCards(queryClient),   // the card's note count
      ]),
  });
}

export const useAddNote = (questId: string) =>
  useNoteMutation(questId, (body: string) => api("POST", "/quests/{questId}/log", { path: { questId }, body: { body } }));

export const useEditNote = (questId: string) =>
  useNoteMutation(questId, ({ id, body }: { id: string; body: string }) =>
    api("PATCH", "/log/{id}", { path: { id }, body: { body } }));

export const useDeleteNote = (questId: string) =>
  useNoteMutation(questId, (id: string) => api("DELETE", "/log/{id}", { path: { id } }));
