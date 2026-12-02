# Norn — Requirements

| | |
|---|---|
| **Status** | Draft |
| **Author** | _you_ |
| **Reviewers** | _mentor_ |
| **Last updated** | _YYYY-MM-DD_ |
| **Version** | 0.1 |

> **How to use this template:** Replace every blockquote prompt (`> ...`) with your own writing, then delete the prompt. Keep this doc about **what** Norn must do and **why**. If you catch yourself naming a library, table, endpoint, or algorithm, that sentence belongs in the design doc instead.

---

## 1. Problem statement & vision

> - I need a way to track my tasks, projects, and assignments. I need a tool to easily manage their progress and stay up to date with them.
> - I'm building this myself because I want to learn building a production ready full stack project. I want to show it as a resume project.
> - Vision: Norn is an elgent, easy to use task manager.

## 2. Goals & non-goals (v1)

### Goals

| ID | Goal | How I'll know |
|---|---|---|
| G1 | **Capture without friction.** When something comes to mind, I can get it into Norn before I lose the thought. | A new Quest can be captured from any screen in under 10 seconds, with only a title required. |
| G2 | **Know what needs me today.** Opening Norn tells me what's overdue, what's due today, and what I'm in the middle of, without searching. | That information is on one screen, with zero filtering. |
| G3 | **See progress at a glance.** For any Saga, I can see what hasn't started, what's in progress, and what's done, and change a Quest's state in one gesture. | Moving a Quest to another state takes a single drag or a single menu choice. |
| G4 | **Keep the board focused.** Ideas and "someday" work stay out of sight until I commit to them, and finished work can be cleared away without being lost. | The board shows only committed work; archived Quests can be restored. |
| G5 | **Trust my data.** Nothing I enter is lost or silently overwritten, whether I use two devices at once or the server fails. | No lost updates under concurrent edits; data can be restored from a backup. |
| G6 | **Demonstrate production-grade engineering.** Someone evaluating me can see, in about 10 minutes, that Norn is built, tested, and shipped the way a professional team would do it. | A live demo, a clear README, and automated tests and CI/CD that run on every change. |

### Non-goals

> The project will NOT include real-time collaboration, shared projects, attachments, notifications, native apps, integrations.

## 3. Users & personas

| Persona | Who they are | What they want | What they must **not** be able to do |
|---|---|---|---|
| **Member** | Anyone with a registered account. I'm the primary member and power user. | Manage their own Sagas and Quests day to day, on desktop and phone. | See, change, or even detect the existence of another member's data. |
| **Demo visitor** | Someone curious about the project, often sent from my resume or GitHub. | Try every feature immediately, with no sign-up, using realistic sample data. | Reach the real instance or its data; change the demo account's credentials or delete it; leave changes that outlive the next scheduled demo reset. |
| **Reviewer** | An interviewer or engineer evaluating my work. Usually never logs in. | Understand what Norn does, how it's built, and how it's verified, in about 10 minutes, from the README, docs, CI results, and the demo. | Needs nothing special. They get the same access as the public, so nothing sensitive (secrets, real data) may appear in the repo, docs, or CI logs. |
| **Operator** | Me, wearing the "running it in production" hat. | Deploy changes, watch the app's health, and restore data after a failure, with documented steps. | Be forced into manual, undocumented steps on the server for routine work. |

## 4. Glossary

**Hierarchy:** a **Saga** contains many **Quests**, and a **Quest** contains many **Tasks**. **Quests are the cards** on the board. Tasks are a checklist inside a Quest and never appear on the board by themselves.

| Term | Meaning in Norn | (Myth / origin) |
|---|---|---|
| **Norn** | The app. | The three Norns of Norse mythology, who weave fate: Urd, Verdandi, and Skuld. |
| **Saga** | A long-running area of work or goal that groups related Quests, e.g. "Job search" or "Home renovation". Each belongs to exactly one member. | A long story of deeds. |
| **Quest** | A single piece of work you want to finish: the unit you plan, prioritize, and move across the board. Has a title, and optionally a description, due date, priority, Tasks, and Links. Belongs to exactly one Saga. | A hero's undertaking. |
| **Task** | One checklist step inside a Quest. It's either done or not done. In v1 it has no status, due date, or priority of its own. | — |
| **Status** | Where a Quest is in its life. Every Quest has exactly one: Backlog, Skuld, Verdandi, or Urd. | — |
| **Backlog** | Quests captured but not yet committed to. They're kept off the board, so the board shows only work you intend to do. | — |
| **Board** | The view of one Saga's committed Quests, in three columns: Skuld, Verdandi, Urd. | — |
| **Skuld** | Status/column: **To Do**. Committed to, but not started. | "What shall be": the Norn of the future. |
| **Verdandi** | Status/column: **In Progress**. Actively being worked on. | "What is becoming": the Norn of the present. |
| **Urd** | Status/column: **Done**. Finished. | "What has been": the Norn of the past. |
| **Priority** | How important a Quest is relative to others, chosen from a fixed set of levels (defined in §5.3). | — |
| **Due date** | The calendar date (no time of day) a Quest should be finished by. Optional. | — |
| **Today** | The current calendar date in the **member's own timezone**, not the server's. | — |
| **Overdue** | A Quest whose due date is before Today and whose status is not Urd. | — |
| **Link** | A web address (URL) attached to a Quest, with an optional label, e.g. a job posting or a doc. Links *between* Quests are an open question (§10). | — |
| **Archive** | Hide a Quest or Saga from all default views without destroying it. Can be undone. | — |
| **Delete** | Permanently remove a Quest or Saga and everything inside it. Cannot be undone. | — |

## 5. Functional requirements

> **Format.** Give each requirement a stable ID so later documents, tests, and PRs can reference it. Use `FR-<AREA>-<NN>`, for example `FR-AUTH-01`.
>
> Write each one as a user story with acceptance criteria:
>
> ```
> ### FR-XXX-01 — <short name>   [Must | Should | Could]
> As a <persona>, I want <capability>, so that <benefit>.
>
> Acceptance criteria:
> - Given <context>, when <action>, then <observable result>.
> - Given ..., when ..., then ...
> ```
>
> Here's an example from an unrelated app, a library system, so you can see the shape:
>
> ```
> ### FR-LOAN-03 — Renew a loan   [Should]
> As a member, I want to renew a book before it's due, so that I avoid a late fee.
>
> Acceptance criteria:
> - Given a loan due in the future with no holds, when I click Renew, then the due date moves 14 days later.
> - Given a book another member has on hold, when I try to renew, then I see why I can't and the due date is unchanged.
> ```
>
> **Test for a good criterion:** could a Playwright test or an API test check it with a yes or no? If not, rewrite it.

### 5.1 Accounts & authentication (`AUTH`)

> Registration, login, logout, staying logged in, and what happens with a wrong password. Is password reset in v1? What does someone who isn't logged in see?

### 5.2 Sagas — projects (`SAGA`)

> Create, rename, archive, delete? What happens to a Saga's Quests when it's archived or deleted? Does each Saga have a short key for Quest IDs (like `NRN-12`)?

### 5.3 Quests — tickets (`QUEST`)

> Fields: title, description, due date, priority, subtasks, links. For each field: required or optional? Any limits? What are the priority levels? What does "links" mean: URLs, relationships to other Quests, or both? Can a description use formatting?

### 5.4 Board (`BOARD`)

> The three columns (Skuld, Verdandi, Urd). Moving a Quest between columns and reordering it within one. What happens to a Quest in Urd over time? Is there a way to move a card without dragging? (Think keyboard users and phones.)

### 5.5 Backlog (`BACKLOG`)

> How does the backlog differ from Skuld? How does a Quest get from the backlog onto the board, and back again? Is the backlog ordered by priority, manually, or both?

### 5.6 Quick add (`QUICK`)

> How fast should capturing a Quest be? From which screens? How few fields does it need? Is there any shorthand syntax?

### 5.7 Filters & search (`FILTER`)

> What can you filter by? Does a filter survive a page refresh, or can you share it as a link? Is text search included?

### 5.8 Today view (`TODAY`)

> Exactly which Quests appear? Define "today", since timezones matter. Are overdue Quests shown? In what order?

### 5.9 Mobile (`MOBILE`)

> Which features must work on a phone, and which can be desktop-only? What's the smallest screen width you support?

## 6. Non-functional requirements

> Make each one measurable. "Fast" isn't a requirement; "p95 page load under X s on a mid-range phone" is. Use IDs like `NFR-PERF-01`.

- **Performance:** >
- **Accessibility:** > Which WCAG level? Keyboard-only use? Contrast, given the dark theme?
- **Security & privacy:** > What must user A never see or change of user B's? How are passwords handled?
- **Concurrency / data integrity:** > What happens if you reorder cards in two tabs or devices at once? State the *guarantee* you want, not how you'll deliver it.
- **Reliability & recovery:** > How much data can you afford to lose (RPO)? How long can the app be down (RTO)?
- **Compatibility:** > Which browsers and devices?

## 7. Quality & delivery requirements

> These requirements exist because this is a resume project. Say what must be true, not how it's done.

- **Testing:** > Which test layers must exist (unit, API, contract, E2E) and what each must cover at minimum.
- **CI/CD:** > What must happen on every PR? On every merge to main?
- **Demo instance:** > Who is it for? What data does it have? How does it stay clean?
- **Backups:** >
- **Documentation:** > What docs must exist for a stranger to run, understand, and evaluate the project?

## 8. Constraints & assumptions

> **Constraints** are things you can't change: the chosen stack, hosting on Hostinger, a solo developer, budget, time.
> **Assumptions** are things you believe but haven't verified. Hint: which Hostinger *plan type* can actually run an ASP.NET Core API and PostgreSQL? Write down what you're assuming.

## 9. Prioritization (MoSCoW)

> Sort the requirement IDs into four buckets. Rule of thumb: if the Musts alone wouldn't be a usable v1 you'd show a recruiter, rebalance.

| Must | Should | Could | Won't (v1) |
|---|---|---|---|
| | | | |

## 10. Open questions

> Anything undecided. Give each item an owner (you) and, if you can, a "decide by" milestone.

| # | Question | Decide by |
|---|---|---|
| 1 | Should Quests be able to link to other Quests (e.g. "blocks", "relates to"), or only to URLs in v1? | Before design doc |
| 2 | Does every demo visitor share one demo account (simple, but visitors see each other's changes until the reset), or does each visitor get a private sandbox? | Before design doc |
| 3 | Should Tasks ever get their own status or due date, or stay a simple checklist? | v2 |

## 11. Success criteria

> How will you know v1 is *done*? How will you know it's *resume-ready*? Make it a checklist you could tick off.

---

## Decision log

> Record decisions already made, with a one-line reason each. You've already decided four things in conversation. Write them here in your own words, and ask yourself whether each one is a *requirement* or really a *design* choice.

| Date | Decision | Reason |
| 12/02/2026 | Wrote the project goals, users, glossary | To solidfy scope of project |
| | | |
