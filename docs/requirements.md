# Norn — Requirements

| | |
|---|---|
| **Status** | Approved |
| **Author** | Jonathan Mecham |
| **Reviewers** | Claude (mentor) |
| **Last updated** | 2026-12-04 |
| **Version** | 1.0 |
| **Design board** | [Norn — Design Board](https://claude.ai/artifact/5xBtG5huUSCtXFfRGBZjTv) |

This document covers **what** Norn must do and **why**. **How** it's built (architecture, data model, API, algorithms) belongs in [`design.md`](design.md).

**Requirement IDs** have the form `FR-<AREA>-<NN>` (functional), `NFR-<AREA>-<NN>` (non-functional), or `QR-<AREA>-<NN>` (quality and delivery). An ID never changes or gets reused once assigned, even if its requirement is dropped. Designs, tests, and PRs refer to requirements by these IDs.

---

## 1. Problem statement & vision

**Problem.** I juggle work in several areas at once: job applications, side projects, coursework, and things at home. Right now it's scattered across notes apps, browser tabs, and my memory, so I lose track of what's due, what I've already started, and what I've finished. Team tools like Jira take too much ceremony for one person. Simple to-do lists can't show work moving through stages, or what needs my attention *today*.

**Why build it myself.** Norn is a learning and resume project. I want to build, ship, and run a production-ready full-stack app end to end. So I optimize for **engineering quality** (tests, CI/CD, security, operability, documentation) over the number of features. A small feature set done properly beats a large one done loosely.

**Vision.** Norn is a calm, fast personal planner that shows me what has been, what is, and what shall be, across everything I'm working on.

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

### Non-goals (v1)

Norn v1 will **not** include:
- Real-time collaboration, or Sagas shared between members.
- File attachments.
- Notifications or reminders (email, push, SMS).
- Native mobile or desktop apps.
- A phone-optimized experience. Norn is desktop-first; on a phone it's usable, not polished (§5.9).
- Offline use.
- Integrations with other tools (calendars, GitHub, Slack, etc.) or import/export.
- Recurring Quests, comments, time tracking, labels/tags, or custom workflows and columns.
- Languages other than English.

## 3. Users & personas

| Persona | Who they are | What they want | What they must **not** be able to do |
|---|---|---|---|
| **Member** | Anyone with a registered account. I'm the primary member and power user. | Manage their own Sagas and Quests day to day, mainly on a desktop or laptop. | See, change, or even detect the existence of another member's data. |
| **Demo visitor** | Someone curious about the project, often sent from my resume or GitHub. | Try every feature immediately, with no sign-up, in a private sandbox of realistic sample data. | Reach the real instance or its data; see or affect any other visitor's sandbox; keep a sandbox beyond its 24-hour lifetime. |
| **Reviewer** | An interviewer or engineer evaluating my work. Usually never logs in. | Understand what Norn does, how it's built, and how it's verified, in about 10 minutes, from the README, docs, CI results, and the demo. | Needs nothing special. They get the same access as the public, so nothing sensitive (secrets, real data) may appear in the repo, docs, or CI logs. |
| **Operator** | Me, wearing the "running it in production" hat. | Deploy changes, watch the app's health, and restore data after a failure, with documented steps. | Be forced into manual, undocumented steps on the server for routine work. |

## 4. Glossary

**Hierarchy:** a **Saga** contains many **Quests**, and a **Quest** contains many **Tasks**. **Quests are the cards** on the board. Tasks are a checklist inside a Quest and never appear on the board by themselves.

| Term | Meaning in Norn | (Myth / origin) |
|---|---|---|
| **Norn** | The app. | The three Norns of Norse mythology, who weave fate: Urd, Verdandi, and Skuld. |
| **Saga** | A long-running area of work or goal that groups related Quests, e.g. "Job search" or "Home renovation". Each belongs to exactly one member. | A long story of deeds. |
| **Saga key** | A short, unique code for a Saga (e.g. `JOB`), used as the prefix of its Quest IDs. | — |
| **Quest** | A single piece of work you want to finish: the unit you plan, prioritize, and move across the board. Has a title, and optionally a description, due date, priority, Tasks, Links, and Relations. Belongs to exactly one Saga. | A hero's undertaking. |
| **Quest ID** | A Quest's human-readable identifier: its Saga key plus a number, e.g. `JOB-12`. | — |
| **Task** | One checklist step inside a Quest. It's either done or not done. In v1 it has no status, due date, or priority of its own. | — |
| **Status** | Where a Quest is in its life. Every Quest has exactly one: Backlog, Skuld, Verdandi, or Urd. | — |
| **Backlog** | Quests captured but not yet committed to. They're kept off the board, so the board shows only work you intend to do. | — |
| **Board** | The view of one Saga's committed Quests, in three columns: Skuld, Verdandi, Urd. | — |
| **Skuld** | Status/column: **To Do**. Committed to, but not started. | "What shall be": the Norn of the future. |
| **Verdandi** | Status/column: **In Progress**. Actively being worked on. | "What is becoming": the Norn of the present. |
| **Urd** | Status/column: **Done**. Finished. | "What has been": the Norn of the past. |
| **Priority** | How important a Quest is relative to others: **Urgent**, **High**, **Medium** (the default), or **Low**. | — |
| **Due date** | The calendar date (no time of day) a Quest should be finished by. Optional. | — |
| **Today** | The current calendar date in the **member's own timezone**, not the server's. | — |
| **Overdue** | A Quest whose due date is before Today and whose status is not Urd. | — |
| **Link** | A web address (URL) attached to a Quest, with an optional label, e.g. a job posting or a doc. | — |
| **Quest Log** | A Quest's history: entries Norn writes automatically when the Quest is created, moved, or edited, plus **notes** the member writes. Newest first. | "What has been": Urd's part of the story, kept for every Quest. |
| **Relation** | A connection between two of a member's Quests: **blocks / is blocked by**, or **relates to**. A Quest is **blocked** while a Quest that blocks it isn't in Urd. | — |
| **Archive** | Hide a Quest or Saga from all default views without destroying it. Can be undone. | — |
| **Delete** | Permanently remove a Quest or Saga and everything inside it. Cannot be undone. | — |
| **Today view** | The screen that collects what needs the member today, across all their Sagas (§5.8). | — |
| **Quick add** | The fastest way to capture a new Quest from anywhere (§5.6). | — |

## 5. Functional requirements

Priorities are shown in brackets: **[Must]**, **[Should]**, **[Could]**. §9 collects them.

### 5.1 Accounts & authentication (`AUTH`)

#### FR-AUTH-01 — Register   [Must]
As a visitor **with an invite code**, I want to create an account with my email and a password, so that I have my own private space in Norn.

*Sign-up is invite-only (decision log 2026-12-11): the form asks for an invite code that the Operator configures on the server. With no code configured, sign-up is closed.*

Acceptance criteria:
- Given a valid email, a display name, and a password that meets NFR-SEC-02, when I register, then my account is created, I'm logged in, and I see an empty state that invites me to create my first Saga.
- Given an email that's already registered, when I try to register with it, then no second account is created and I see an error.
- Given a password that breaks NFR-SEC-02, when I submit, then I'm told which rule it breaks and no account is created.
- Given I register, then my timezone is set from my browser (changeable under FR-AUTH-06).

#### FR-AUTH-02 — Log in   [Must]
As a member, I want to log in with my email and password, so that I can reach my Sagas from any device.

Acceptance criteria:
- Given correct credentials, when I log in, then I land on the Today view (FR-TODAY-04).
- Given a wrong password *or* an unknown email, when I log in, then I see the same message ("Email or password is incorrect") either way, so nobody can tell which emails are registered.
- Given I logged in and closed the browser, when I reopen Norn within 14 days, then I'm still logged in. After 14 days without activity I have to log in again.

#### FR-AUTH-03 — Log out   [Must]
As a member, I want to log out, so that nobody else using this device can see my data.

Acceptance criteria:
- Given I'm logged in, when I log out, then I'm taken to the login page.
- Given I've logged out, when I press Back or reload a page I had open, then none of my data is shown and I'm sent to the login page.

#### FR-AUTH-04 — Protect every page   [Must]
As a member, I want every page with my data to require a login, so that my data is private.

Acceptance criteria:
- Given I'm not logged in, when I open any Norn address other than login, register, or the demo entry, then I'm sent to the login page.
- Given I was sent to log in from a specific page, when I log in, then I'm returned to that page.

#### FR-AUTH-05 — Slow down password guessing   [Should]
As a member, I want repeated failed logins to be throttled, so that nobody can guess my password by brute force.

Acceptance criteria:
- Given 5 failed login attempts for one email within 15 minutes, when another attempt is made, then it's rejected for 15 minutes with a message saying to try again later, even if the password is correct.

#### FR-AUTH-06 — Profile settings   [Must]
As a member, I want to change my display name and timezone, so that "today" and "overdue" match where I actually am.

Acceptance criteria:
- Given I change my timezone, when I open the Today view, then it groups Quests using the new timezone (FR-TODAY-02).

#### FR-AUTH-07 — Reset a forgotten password   [Won't (v1)]
As a member, I want to reset my password by email, so that I'm not locked out forever.

*Deferred:* with only 1–3 real members, sending email isn't worth the extra provider, cost, and setup in v1. Until then, the Operator resets passwords by following the runbook (FR-AUTH-09). If it's built later, these criteria apply:
- Given I request a reset for any email, then I see the same confirmation whether or not the email is registered.
- Given I use a reset link more than 1 hour old, or one already used, then the reset is refused.

#### FR-AUTH-09 — Operator-assisted password reset   [Must]
As the Operator, I want a documented, safe way to reset a member's password, so that nobody is locked out while email reset doesn't exist.

Acceptance criteria:
- Given the runbook, when I follow the reset procedure for a member's email, then that member gets a one-time temporary password and must choose a new one at their next login.
- Given a reset, then the member's existing sessions on every device are logged out.
- Given the procedure, then it never requires editing the database by hand.

#### FR-AUTH-08 — Delete my account   [Could]
As a member, I want to delete my account, so that my data doesn't outlive my use of Norn.

Acceptance criteria:
- Given I confirm by typing my password, when I delete my account, then all my Sagas, Quests, and Tasks are permanently removed and I'm logged out.

### 5.2 Sagas (`SAGA`)

#### FR-SAGA-01 — Create a Saga   [Must]
As a member, I want to create a Saga, so that I can group related Quests.

Acceptance criteria:
- Given a name of 1–80 characters, when I create a Saga, then it appears in my Saga list and its empty board opens.
- Given I type a name, then a Saga key of 2–5 uppercase letters is suggested from it, and I can edit the suggestion.
- Given a key I already use on another of my Sagas (active or archived), when I save, then I'm told it's taken and nothing is created.
- Given I don't pick a color, then the Saga gets a default color from a fixed palette.

#### FR-SAGA-02 — List and switch Sagas   [Must]
As a member, I want to see my Sagas and switch between them, so that I can move between areas of my life quickly.

Acceptance criteria:
- Given I have several active Sagas, when I open the Saga switcher, then I see all of them, in alphabetical order.
- Given I pick a Saga, then its board opens. Next time I open the board area, Norn opens the Saga I used last.

#### FR-SAGA-03 — Edit a Saga   [Must]
As a member, I want to rename a Saga or change its color, so that it stays meaningful over time.

Acceptance criteria:
- Given I rename a Saga, then the new name shows everywhere after a refresh.
- Given an existing Saga, then its key **cannot** be changed, so Quest IDs I've already written down elsewhere keep working.

#### FR-SAGA-04 — Archive and restore a Saga   [Should]
As a member, I want to archive a Saga I'm finished with, so that it stops cluttering my views without losing its history.

Acceptance criteria:
- Given I archive a Saga, then it disappears from the switcher, the Today view, and filter results, and its Quests are untouched.
- Given an archived Saga, when I restore it from the "Archived Sagas" list, then it comes back exactly as it was.

#### FR-SAGA-05 — Delete a Saga   [Should]
As a member, I want to permanently delete a Saga, so that I can remove things I never want back.

Acceptance criteria:
- Given I choose Delete, then I must type the Saga's name to confirm.
- Given I confirm, then the Saga and all its Quests, Tasks, and Links are permanently removed and can't be recovered from the app.

### 5.3 Quests (`QUEST`)

#### FR-QUEST-01 — Create a Quest   [Must]
As a member, I want to create a Quest in a Saga, so that I can track a piece of work.

Acceptance criteria:
- Given a title of 1–200 characters, when I create a Quest from a board column's add button, then it appears at the top of that column with that status.
- Given a new Quest, then it gets the next Quest ID in its Saga (e.g. `JOB-13`). An ID is never reused, even after a Quest is deleted.
- Given an empty or whitespace-only title, then the Quest isn't created and I'm told why.

#### FR-QUEST-02 — View and edit a Quest   [Must]
As a member, I want to open a Quest and edit its details, so that I can keep it up to date.

Acceptance criteria:
- Given I open a Quest from any view, then I see its ID, title, status, priority, due date, description, Tasks, Links, Relations, and when it was created, last updated, and (if in Urd) completed.
- Given I edit any field and save, when I refresh, then the change is still there.
- Given an open Quest, then it has its own address, so reloading or bookmarking the page reopens that Quest.

#### FR-QUEST-03 — Format the description   [Should]
As a member, I want simple formatting in descriptions, so that longer notes stay readable.

Acceptance criteria:
- Given a description using headings, bold, italics, lists, links, or code, when I view the Quest, then it's shown formatted.
- Given a description is limited to 10,000 characters, when I go over, then I'm told and can't save.
- Given a description containing script or HTML meant to run in the browser, then it's shown as harmless text and nothing executes (NFR-SEC-04).

#### FR-QUEST-04 — Set priority   [Must]
As a member, I want to give a Quest a priority, so that I know what matters most.

Acceptance criteria:
- Given a new Quest, then its priority is Medium.
- Given I change the priority to Urgent, High, Medium, or Low, then the card shows it with both an icon/label **and** a color (never color alone — NFR-A11Y-03).

#### FR-QUEST-05 — Set a due date   [Must]
As a member, I want to give a Quest an optional due date, so that I can see what's coming and what I've missed.

Acceptance criteria:
- Given I set, change, or clear a due date, then the change persists after a refresh.
- Given a Quest is Overdue (see glossary), then it's visibly marked as overdue everywhere it appears.
- Given a Quest in Urd with a past due date, then it's **not** marked overdue.

#### FR-QUEST-06 — Manage Tasks   [Must]
As a member, I want a checklist of Tasks inside a Quest, so that I can break work into steps.

Acceptance criteria:
- Given an open Quest, then I can add, rename, check, uncheck, reorder, and delete Tasks, and every change persists after a refresh.
- Given a Quest with Tasks, then its card shows progress (e.g. "2/5").
- Given I check off every Task, then the Quest **doesn't** change status by itself. Moving it to Urd is always my choice.
- Given a Quest already has 50 Tasks, when I try to add another, then I'm told the limit has been reached.

#### FR-QUEST-07 — Attach Links   [Should]
As a member, I want to attach web links to a Quest, so that related pages are one click away.

Acceptance criteria:
- Given a URL starting with `http://` or `https://` and an optional label, when I add it, then it shows on the Quest, using the label if there is one.
- Given any other kind of address (e.g. `javascript:`), then it's rejected.
- Given I click a Link, then it opens in a new tab.
- Given a Quest already has 20 Links, then I can't add another.

#### FR-QUEST-08 — Archive and restore a Quest   [Should]
As a member, I want to archive Quests, so that old work stops cluttering my views without being lost.

Acceptance criteria:
- Given I archive a Quest, then it no longer appears on the board, in the backlog, in the Today view, or in filter results by default.
- Given a Saga's "Archived Quests" list, when I restore a Quest, then it returns to the top of the column it had when it was archived.

#### FR-QUEST-09 — Delete a Quest   [Must]
As a member, I want to delete a Quest I created by mistake, so that it's gone for good.

Acceptance criteria:
- Given I choose Delete, then I must confirm before anything is removed.
- Given I confirm, then the Quest, its Tasks, its Links, and its Quest Log are permanently removed.

#### FR-QUEST-10 — Move a Quest to another Saga   [Could]
As a member, I want to move a Quest to a different Saga, so that I can fix where I filed it.

Acceptance criteria:
- Given I move `JOB-12` to the Saga with key `HOME`, then it gets the next `HOME` ID and keeps all its fields, Tasks, Links, and Relations.

#### FR-QUEST-11 — Relate Quests to each other   [Should]
As a member, I want to connect Quests that depend on or relate to each other, so that I can see what's holding work up.

Acceptance criteria:
- Given an open Quest, when I add a Relation, then I can find the other Quest by its ID or title across all my Sagas, and choose **blocks**, **is blocked by**, or **relates to**.
- Given `JOB-3` blocks `JOB-7`, then `JOB-3` shows "blocks JOB-7" and `JOB-7` shows "is blocked by JOB-3". Each related Quest opens when selected.
- Given `JOB-7` is blocked by a Quest that isn't in Urd, then `JOB-7`'s card shows a "Blocked" marker. Once every Quest blocking it is in Urd, the marker disappears.
- Given I try to relate a Quest to itself, add the same Relation twice, or make two Quests block each other, then it's rejected and I'm told why.
- Given a related Quest is deleted, then the Relation disappears from the other Quest. If a related Quest is archived, the Relation stays and shows it as archived.
- Given a Quest already has 20 Relations, then I can't add another.

#### FR-QUEST-12 — Edit beside the board   [Should]
As a member on a wide screen, I want a Quest's details to open beside the board instead of covering it, so that I can edit while still seeing my columns.

Acceptance criteria:
- Given a window 1440 px wide or wider, when I open a Quest, then its details appear in a side panel and all three columns stay visible (narrower, but readable).
- Given the side panel is open, when I open a different card, then the panel switches to that Quest without closing.
- Given a narrower window, then details open over the board instead (as in FR-QUEST-02).
- Given the panel is open, when I press Esc, then it closes and focus returns to the card I opened.

#### FR-QUEST-13 — Quest Log   [Should]
As a member, I want each Quest to keep a record of what happened to it, with room for my own notes, so that I can see its story: when I started it, how long it sat, and what I decided along the way.

Acceptance criteria:
- Given an open Quest, then its **Quest Log** lists entries newest first, each with the date and time in my time zone.
- Given I create, move, complete, reopen, archive, or restore a Quest, then the log gains an entry saying what happened, e.g. "Moved from Skuld to Verdandi" or "Sent to the Backlog".
- Given I change the title, priority, or due date, then the entry shows the old and new value. Given I edit the description, then the entry says "Description edited" without copying the text.
- Given I add, check, uncheck, or delete a Task, then the log says so and names the Task. Renaming or reordering Tasks isn't logged.
- Given I change the same field several times within 2 minutes, then the log shows one entry from the first value to the last. Reordering a Quest within its column isn't logged.
- Given an open Quest, when I write a note and save it, then it appears in the log at the time I saved it. I can edit or delete my notes. Edited notes are marked "edited". Automatic entries can't be edited or deleted.
- Given a note longer than 2,000 characters, or a Quest that already has 200 notes, then the note is refused and I'm told why.
- Given a long log, then I see the latest 50 entries first and can load older ones.
- Given I archive a Quest, then its log is kept. Given I delete it, then the log is deleted with it (FR-QUEST-09).

### 5.4 Board (`BOARD`)

#### FR-BOARD-01 — View a Saga's board   [Must]
As a member, I want to see a Saga's committed Quests in three columns, so that I see progress at a glance (G3).

Acceptance criteria:
- Given a Saga, when I open its board, then I see the columns Skuld, Verdandi, and Urd, each with its plain-English meaning (To Do, In Progress, Done) and a count of its Quests.
- Given a card, then it shows the Quest ID, title, priority, due date (with overdue, due-today and due-soon marking), Task progress, and a "Blocked" marker when it applies (FR-QUEST-11).
- Given a card that has sat in its column (or the Backlog) for a day or more, then it shows how long, e.g. "4d", in weeks after two weeks. Given its Quest has notes, then it shows how many (FR-QUEST-13).
- Given Quests in the backlog or archived, then they're **not** on the board.

#### FR-BOARD-02 — Move a Quest between columns by dragging   [Must]
As a member, I want to drag a card to another column, so that I can update its status in one gesture.

Acceptance criteria:
- Given a Quest in Skuld, when I drag it into Verdandi, then its status becomes Verdandi, it appears exactly where I dropped it, and it's still there after a refresh or on another device.
- Given I move a Quest into Urd, then its completion date is recorded. If I move it out of Urd, the completion date is cleared.

#### FR-BOARD-03 — Reorder within a column   [Must]
As a member, I want to drag a card up or down within a column, so that the order reflects what I'll do next.

Acceptance criteria:
- Given a column with Quests A, B, C, when I drop C between A and B, then the order is A, C, B, and it stays that way after a refresh.

#### FR-BOARD-04 — Move a card without dragging   [Must]
As a member using a keyboard, a screen reader, or a phone, I want to move cards without dragging, so that the board works for everyone.

Acceptance criteria:
- Given a card has keyboard focus, when I use the documented keys, then I can move it up, down, and to the neighboring columns, and the new position persists.
- Given any card, when I open its "Move to…" menu, then I can send it to the top or bottom of Skuld, Verdandi, Urd, or the Backlog.
- Given a move made this way, then a screen reader announces the result (e.g. "JOB-12 moved to Verdandi, position 2 of 4").

#### FR-BOARD-05 — Keep Urd tidy   [Should]
As a member, I want to clear finished work off the board in bulk, so that Urd doesn't grow forever.

Acceptance criteria:
- Given a Quest moved into Urd, then it lands at the top of Urd.
- Given Urd has Quests, when I choose "Archive all done" and confirm, then every Quest in Urd is archived (FR-QUEST-08).

#### FR-BOARD-06 — Helpful empty states   [Should]
As a new member, I want empty boards and columns to tell me what to do, so that I'm never staring at a blank screen.

Acceptance criteria:
- Given a Saga with no Quests on the board, then the board explains the three columns and offers Quick add.
- Given an empty column while I'm dragging, then it shows where I can drop.

#### FR-BOARD-07 — Never lose a move to a concurrent change   [Must]
As a member who uses several tabs and devices, I want moves made in different places not to undo each other, so that I can trust the board (G5).

Acceptance criteria:
- Given the same board open in tabs 1 and 2, when I move Quest A in tab 1 and then Quest B in tab 2 without refreshing, then both moves are kept, and both tabs show both moves after a refresh.
- Given tab 2 is out of date and I move a Quest there, then my move is either applied on top of the latest state, or rejected with a visible notice that the board changed, after which tab 2 shows the current state. A move is **never** silently lost or reverted.
- Given any sequence of moves, then every Quest appears exactly once on the board, never duplicated or missing (NFR-DATA-02).

#### FR-BOARD-08 — Saga progress bar   [Could]
As a member, I want a small progress bar for the Saga I'm viewing, so that I get a sense of momentum as Quests reach Urd.

Acceptance criteria:
- Given a board with 9 Quests, 3 of them in Urd, then the progress bar reads "3 / 9" and is one-third filled. Backlog and archived Quests don't count.
- Given a Quest moves into or out of Urd, then the bar updates immediately, without a refresh.
- Given a screen reader, then the bar is announced as text (e.g. "3 of 9 Quests on the board done"), not just shown as a shape.
- Given I turn it off in my profile settings, then it isn't shown.

#### FR-BOARD-09 — "Quest complete" moment   [Could]
As a member, I want a brief, satisfying confirmation when I finish a Quest, so that finishing work feels rewarding.

Acceptance criteria:
- Given I move a Quest into Urd by any method (drag, keyboard, menu, Today view), then a "Quest complete" notice shows its ID and title for about 3 seconds, then fades.
- Given several Quests finish quickly one after another, then notices don't pile up: each new one replaces the last.
- Given my device asks for reduced motion, then the notice appears and disappears without animation (NFR-A11Y-04).
- Given a screen reader, then the notice is announced once, politely, without moving focus.

#### FR-BOARD-10 — Move several Quests at once   [Could]
As a member, I want to select several cards and move them together, so that tidying the board is quick.

Acceptance criteria:
- Given I Shift-click or Ctrl/Cmd-click cards, then each selected card is visibly marked, and a bar shows how many are selected.
- Given several selected cards, when I drag one of them or use "Move to…", then all of them move, keeping their relative order.
- Given a selection, when I press Esc, then the selection clears.
- Given I turn it off in my profile settings, then it isn't shown.

### 5.5 Backlog (`BACKLOG`)

#### FR-BACKLOG-01 — View a Saga's backlog   [Must]
As a member, I want a separate list of Quests I haven't committed to, so that ideas don't clutter the board (G4).

Acceptance criteria:
- Given a Saga, when I open its backlog, then I see all its Backlog Quests as cards with the same information as on the board, plus a count.

#### FR-BACKLOG-02 — Order the backlog by hand   [Must]
As a member, I want to arrange the backlog in my own order, so that the most likely next Quests are at the top.

Acceptance criteria:
- Given a backlog, when I reorder Quests by dragging, by keyboard, or with the "Move to…" menu, then the new order persists after a refresh.

#### FR-BACKLOG-03 — Commit a Quest to the board   [Must]
As a member, I want to move a Quest from the backlog onto the board, so that I can start planning it.

Acceptance criteria:
- Given a Backlog Quest, when I choose "Move to Skuld" (or another column), then it leaves the backlog and appears at the bottom of that column on the board.

#### FR-BACKLOG-04 — Send a Quest back to the backlog   [Must]
As a member, I want to move a Quest off the board into the backlog, so that I can un-commit from it.

Acceptance criteria:
- Given a Quest on the board, when I choose "Move to Backlog", then it leaves the board and appears at the top of the backlog.

#### FR-BACKLOG-05 — Sort the backlog once   [Could]
As a member, I want to sort the backlog by priority or due date in one step, so that I can reorganize it quickly.

Acceptance criteria:
- Given I choose "Sort by priority" and confirm, then the backlog is reordered Urgent → Low (ties broken by due date, earliest first), and that becomes the saved manual order.

### 5.6 Quick add (`QUICK`)

#### FR-QUICK-01 — Open Quick add from anywhere   [Must]
As a member, I want to start capturing a Quest from any screen, so that I don't lose a thought (G1).

Acceptance criteria:
- Given I'm on any logged-in screen, when I press the Quick add keyboard shortcut or the always-visible Quick add button, then a Quick add field opens with the cursor in it.
- Given the shortcut, then it does nothing while I'm typing in another text field.

#### FR-QUICK-02 — Capture with only a title   [Must]
As a member, I want to save a Quest by typing a title and pressing Enter, so that capture takes seconds.

Acceptance criteria:
- Given I type a title and press Enter, then a Quest is created in the **Backlog** of my current Saga (the one I used last), and I see a confirmation with a link to open it.
- Given I want somewhere else, then I can pick a different Saga or status in Quick add before saving.
- Given I have no Sagas yet, when I open Quick add, then I'm asked to name my first Saga before the Quest is saved.
- Given I've just saved, then the field clears and stays open for the next Quest. Pressing Escape closes it.
- Given a timed test, then opening Quick add, typing a 5-word title, and saving takes under 10 seconds.

#### FR-QUICK-03 — Shorthand for common fields   [Should]
As a power user, I want to set priority, due date, and Saga while typing, so that I never need the full form for a quick capture.

Acceptance criteria:
- Given the title "Email recruiter !high @tomorrow #JOB", when I save, then a Quest titled "Email recruiter" is created in Saga `JOB`, with High priority and tomorrow's date (in my timezone) as its due date.
- Supported shorthand: `!urgent` `!high` `!medium` `!low`; `@today` `@tomorrow`, weekday names (`@fri` means the next Friday), and `@YYYY-MM-DD`; `#KEY` for one of my Saga keys.
- Given I'm typing, then a preview shows which fields the shorthand will set before I save.
- Given an unrecognized token (e.g. `#NOPE`), then it stays in the title as plain text.

### 5.7 Filters & search (`FILTER`)

#### FR-FILTER-01 — Filter the board and backlog   [Must]
As a member, I want to narrow the cards I see, so that I can focus.

Acceptance criteria:
- Given filters for priority (one or more levels) and due date (Overdue, Due today, Due this week, No due date), when I apply them, then only matching cards are shown, and each column's count reads "shown of total" (e.g. "3 of 8").
- Given filters are active, then that's clearly shown, and one action clears them all.
- Given filters are active, when I drop a card between two visible cards, then it lands between those same two cards in the full, unfiltered order.

#### FR-FILTER-02 — Search by text   [Should]
As a member, I want to search my Quests by words, so that I can find one fast.

Acceptance criteria:
- Given a search term, then Quests whose title or description contains it (ignoring upper/lowercase) are shown. The search covers the current Saga by default and can be switched to all my Sagas.
- Given search results, then each one shows its Quest ID and Saga, and opens the Quest when selected.

#### FR-FILTER-03 — Filters are kept in the address   [Should]
As a member, I want filters to survive a refresh and be bookmarkable, so that I can return to useful views.

Acceptance criteria:
- Given active filters, when I refresh or open a bookmark of the page, then the same filters are applied.
- Given I change filters, when I press Back, then the previous filters come back.

### 5.8 Today view (`TODAY`)

#### FR-TODAY-01 — See what needs me today   [Must]
As a member, I want one screen showing what needs my attention today across all my Sagas, so that I start my day knowing what matters (G2).

Acceptance criteria:
- Given my active (non-archived) Sagas, then the Today view shows three groups, in this order:
  1. **Overdue**: oldest due date first.
  2. **Due today**.
  3. **In progress**: Quests in Verdandi that aren't overdue or due today.
- Given a Quest matches more than one group, then it appears only once, in the first group it matches.
- Within Overdue, Quests due the same day are ordered by priority (Urgent first). Within the other groups, Quests are ordered by priority, then by due date (none last).
- Each item shows its Quest ID, title, Saga, priority, and due date.
- Given nothing matches, then I see a friendly "Nothing needs you today" message.

#### FR-TODAY-02 — "Today" respects my timezone   [Must]
As a member, I want "today" to mean today where I am, so that nothing is overdue too early or too late.

Acceptance criteria:
- Given my timezone is America/Denver and a Quest is due 2026-12-02, when it's 23:30 on Dec 2 in Denver, then the Quest is in **Due today**. At 00:01 on Dec 3 Denver time, it's in **Overdue**, whatever the server's clock or timezone.

#### FR-TODAY-03 — Act from the Today view   [Must]
As a member, I want to update Quests directly from the Today view, so that I don't have to jump between boards.

Acceptance criteria:
- Given an item in the Today view, then I can change its status with the "Move to…" menu, or open its details, without leaving the page.
- Given I move an item to Urd, then it leaves the Today view at once.

#### FR-TODAY-04 — Today is my home screen   [Should]
As a member, I want Norn to open on the Today view, so that the most useful screen comes first.

Acceptance criteria:
- Given I log in, or open Norn's root address while logged in, then I see the Today view.

#### FR-TODAY-05 — Coming up   [Could]
As a member, I want to see what's due in the next 7 days, so that I can plan ahead.

Acceptance criteria:
- Given Quests due in the next 1–7 days (in my timezone) that aren't in Urd, then they appear in a collapsible "Coming up" group after In progress, ordered by due date.

#### FR-TODAY-06 — Old Norse day name   [Could]
As a member, I want today's date shown with its Old Norse weekday name, so that Norn's theme feels fun without getting in the way.

Acceptance criteria:
- Given the Today view header and the board's status bar, then today's date shows the Old Norse weekday alongside the plain date, e.g. "Þórsdagr · Thursday, December 4".
- Given the weekday is calculated, then it uses Today (the member's timezone), exactly like FR-TODAY-02.
- Weekday names: Sunnudagr, Mánadagr, Týsdagr, Óðinsdagr, Þórsdagr, Frjádagr, Laugardagr.
- Given a screen reader, then the plain English date is read; the Norse name is treated as decoration.

### 5.9 Mobile (`MOBILE`)

Norn is **desktop-first**. On a phone it must be *usable* (so a reviewer opening the demo from their phone doesn't hit a broken page), but it isn't optimized for phones in v1.

#### FR-MOBILE-01 — Usable on a phone   [Should]
As a member or demo visitor on a phone, I want Norn to work, even if it's not tailored to a small screen, so that I'm never blocked.

Acceptance criteria:
- Given a screen 360 px wide or wider, then every Must feature can be completed (using menus instead of dragging is fine), and the page never scrolls sideways except inside the board.
- Given any button or control, then its touch target is at least 44 × 44 px.

#### FR-MOBILE-02 — The board on a phone   [Could]
As a member on my phone, I want a board designed for a small screen, so that I can update progress on the go.

Acceptance criteria:
- Given a narrow screen, then the board shows one column at a time, and I can swipe or tap tabs to switch columns.
- Given a card, then I can move it with the "Move to…" menu, or by pressing and holding, then dragging.
- Given scrolling a column, then the scroll never starts a drag by accident.

#### FR-MOBILE-03 — One tap to what matters   [Should]
As a member on my phone, I want Today, the board, the backlog, and Quick add one tap away, so that common actions are fast.

Acceptance criteria:
- Given any logged-in screen on a narrow display, then navigation to Today, Board, and Backlog, plus a Quick add button, is always visible.

#### FR-MOBILE-04 — Add to home screen   [Won't (v1)]
As a member, I want to add Norn to my phone's home screen, so that it opens like an app.

*Deferred:* Norn is desktop-first (decision log, 2026-12-04). If it's built later:
- Given a supported phone browser, when I add Norn to my home screen, then it has the Norn icon and opens without the browser's address bar. (Offline use is still a non-goal.)

### 5.10 Keyboard shortcuts (`KEYS`)

Desktop power use. These go beyond FR-BOARD-04, which exists so that everything is *possible* without a mouse; these exist to make common actions *fast*.

#### FR-KEYS-01 — Shortcuts for common actions   [Should]
As a desktop member, I want single-key shortcuts for what I do most, so that I can work without reaching for the mouse.

Acceptance criteria:
- Given the board or backlog, then `J` / `K` move focus to the next / previous card, `Enter` opens it, and `1` / `2` / `3` send the focused card to Skuld / Verdandi / Urd (`B` sends it to the Backlog).
- Given any logged-in screen, then `Q` opens Quick add, `/` focuses search, and `G` then `T` / `B` / `L` go to Today / Board / Backlog.
- Given I'm typing in a text field, then no single-key shortcut fires.
- Given a shortcut moves a card, then it behaves exactly like the equivalent "Move to…" choice, including screen-reader announcements and conflict handling (FR-BOARD-04, FR-BOARD-07).

#### FR-KEYS-02 — Shortcut cheat sheet   [Should]
As a desktop member, I want to see every shortcut in one place, so that I can learn them.

Acceptance criteria:
- Given any logged-in screen, when I press `?`, then a cheat sheet lists every shortcut, grouped by screen. `Esc` closes it.
- Given a button that has a shortcut, then its tooltip shows the key.

### 5.11 Hero (`HERO`)

A small reward that grows with you across every Saga, not just one board.

#### FR-HERO-01 — A hero who levels up   [Could]
As a member, I want a character whose picture upgrades as I finish Quests and Sagas, so that my progress over months feels like a journey, not just a count.

Acceptance criteria:
- Given I've finished Quests and Sagas, then my hero's picture is shown with my totals beside it, e.g. "142 Quests · 6 Sagas completed".
- Given my totals reach the next level's threshold, then the hero levels up: the picture changes to the next stage and the level number goes up.
- Given I level up, then I see a brief "Level up" moment, like the "Quest complete" notice (FR-BOARD-09), which respects reduced motion (NFR-A11Y-04) and is announced politely to screen readers.
- Given a Quest counts as finished when it reaches Urd, and a Saga when it's marked as completed, then moving it back out (or restoring the Saga) takes it off the total. Deleting a Quest or Saga doesn't take away levels already earned.
- Given a screen reader, then the hero is described in text (e.g. "Level 4 hero: 142 Quests and 6 Sagas completed"), not only by its picture.
- Given I turn it off in my profile settings, then it isn't shown.

*Decided* (open question 8): the hero has its own **Hero** tool. Levels run 1–50: a Quest is worth 10 XP, a completed Saga 50, and going from level L to L+1 costs 20 + 5·L XP (about 13 Quests for Lv 5, 711 for Lv 50). The look changes at levels 1, 5, 10 … 50: Peasant, Wanderer, Explorer, Warrior, Berserker, Champion, Jarl, Chieftain, King, Legend, Norse God. I can choose a male or female hero on the Hero page; the female hero's Lv 40 and Lv 50 ranks are Queen and Norse Goddess, and switching keeps my level. The artwork is mine.

## 6. Non-functional requirements

All NFRs are **Must** unless marked otherwise.

### Performance (`PERF`)
- **NFR-PERF-01:** On a typical laptop over broadband, the Today view and a board with 200 Quests show their content within **1.5 s** (Largest Contentful Paint, Lighthouse desktop profile). On a mid-range phone over 4G, within **4 s** (Lighthouse mobile profile).
- **NFR-PERF-02:** API requests respond in **≤ 300 ms at the 95th percentile**, measured on the production server under normal load.
- **NFR-PERF-03:** A moved or edited card shows its new state **within 100 ms** of the action, without waiting for the server to confirm.
- **NFR-PERF-04 [Should]:** Each member can have up to 50 Sagas and 500 Quests per Saga with no visible slowdown.

### Accessibility (`A11Y`)
- **NFR-A11Y-01:** Every screen meets **WCAG 2.2 Level AA**.
- **NFR-A11Y-02:** Everything can be done with a keyboard alone, and the element with focus always has a visible indicator.
- **NFR-A11Y-03:** Text contrast is at least **4.5:1** (3:1 for large text and UI controls) in the dark theme. Priority, overdue, and status are never shown by color alone.
- **NFR-A11Y-04:** When the device asks for reduced motion, animations are reduced or removed.

### Security & privacy (`SEC`)
- **NFR-SEC-01 — Data isolation:** Any attempt to read, change, or delete another member's Saga, Quest, Task, or Link gets exactly the same response as if it didn't exist. Automated tests cover every operation (QR-TEST-02).
- **NFR-SEC-02 — Passwords:** at least 12 characters and up to at least 64 characters, with no forced character-type rules, and commonly breached passwords rejected (following NIST SP 800-63B). Passwords are stored only as salted, deliberately slow hashes, and never logged or shown.
- **NFR-SEC-03 — Sessions & transport:** all traffic uses HTTPS, and plain HTTP redirects to HTTPS. Session credentials can't be read by scripts in the page and can't be used by other websites to act on a member's behalf (cross-site request forgery).
- **NFR-SEC-04 — Untrusted content:** anything a member types (titles, descriptions, links, Saga names) can never run as code in any browser.
- **NFR-SEC-05 — Secrets:** no secrets (passwords, keys, connection strings) in the repository, images, or logs. CI fails if a secret is detected.
- **NFR-SEC-06 — Abuse limits:** login, registration, and demo-sandbox requests are rate-limited per IP address, and logins also per account (see FR-AUTH-05, QR-DEMO-05).
- **NFR-SEC-07 — Dependencies:** no known *critical* vulnerabilities in dependencies at release time, checked automatically in CI.
- **NFR-SEC-08 — Privacy:** logs and error reports contain no passwords, Quest content, or other personal data beyond what's needed to diagnose a problem.

### Data integrity (`DATA`)
- **NFR-DATA-01 — No lost updates:** a change based on an out-of-date view of a Quest never silently overwrites a newer change. It's either merged safely (e.g. two moves of different Quests) or rejected with a visible notice, after which the latest state is shown.
- **NFR-DATA-02 — Consistent ordering:** after any sequence of concurrent moves, every client shows the same order after a refresh, and every Quest appears exactly once.
- **NFR-DATA-03 — Visible saving:** if a change fails to save (e.g. the network drops), the member is told and the screen reverts to what's actually saved.

### Reliability & recovery (`REL`)
- **NFR-REL-01 — RPO ≤ 24 h:** at most one day of production data can be lost in a disaster.
- **NFR-REL-02 — RTO ≤ 4 h:** production can be restored from backup within 4 hours by following the runbook.
- **NFR-REL-03:** backups are kept **off the production server**, encrypted, and test-restored at least monthly (QR-BACKUP-01).
- **NFR-REL-04:** 99% monthly availability. This is best effort, honest for a single server.
- **NFR-REL-05 [Should]:** the Operator is alerted within 5 minutes when production stops responding.

### Compatibility (`COMPAT`)
- **NFR-COMPAT-01:** the latest two versions of Chrome, Edge, Firefox, and Safari on desktop; Safari on iOS 17+; current Chrome on Android.
- **NFR-COMPAT-02:** layouts are designed for **1280 px to 2560 px** wide. At 1366 × 768 (a common laptop), all three board columns are visible with no sideways scrolling. From 360 px up, the layout stays usable (FR-MOBILE-01).

### Look & feel (`UX`)
- **NFR-UX-01:** the visual identity is a dark slate background, off-white text, a frost-blue accent, and subtle rune details. It will be finalized on the design board, and it must still meet NFR-A11Y-03.
- **NFR-UX-02:** each column carries its Norse name and its plain meaning, so a first-time visitor understands the board without reading docs.

## 7. Quality & delivery requirements

All QRs are **Must** unless marked otherwise.

### Testing (`TEST`)
- **QR-TEST-01 — Unit:** domain rules are covered by unit tests on both backend and frontend. That includes ordering, Today/overdue/timezone logic, Quick add shorthand parsing, and validation rules.
- **QR-TEST-02 — API integration:** every API operation is tested against a **real PostgreSQL database** of the same major version as production, not mocks or an in-memory substitute. Each operation's tests cover the success path, validation errors, the unauthenticated case, cross-member isolation (NFR-SEC-01), and, for moves and edits, concurrent changes (NFR-DATA-01/02).
- **QR-TEST-03 — Contract:** the frontend and API share one published API contract. CI fails if the API's actual behavior or the frontend's expectations drift from it.
- **QR-TEST-04 — End-to-end:** real-browser tests cover the main path of every **Must** user story at desktop size, on at least Chromium and WebKit, plus one phone-size smoke test (sign in, open the board, move a card with "Move to…"). They include a two-tab concurrent-move scenario (FR-BOARD-07).
- **QR-TEST-05 — Accessibility:** automated accessibility scans run in the end-to-end tests and fail on any *serious* or *critical* issue.
- **QR-TEST-06 [Should] — Coverage:** coverage is reported on every PR, and domain logic stays at ≥ 80% line coverage.
- **QR-TEST-07 — Reliability:** a test that fails intermittently is fixed or quarantined (with an issue opened) within one week. A flaky test can't be "fixed" by re-running CI.
- **QR-TEST-08 — Traceability:** tests are named or tagged with the requirement IDs they verify, so each Must requirement maps to at least one test.

### CI/CD (`CI`)
- **QR-CI-01 — Every pull request:** build; lint and formatting checks; type checks; all test layers; accessibility scan; dependency and secret scans. A PR can't be merged into `main` unless everything passes.
- **QR-CI-02 — Every merge to `main`:** build versioned deployable artifacts, deploy them automatically to production and demo, then run smoke tests against both. A failed deploy can be rolled back to the previous version within 10 minutes by following the runbook.
- **QR-CI-03 — Safe schema changes:** database changes are applied automatically during deploy, and they stay compatible with the previous app version, so a rollback never breaks.
- **QR-CI-04 — One-command local setup:** the whole stack (frontend, API, database) starts locally with one documented command.

### Demo instance (`DEMO`)
- **QR-DEMO-01 — One-click private sandbox:** a public demo runs at its own address. "Try the demo" creates a **private sandbox** for that visitor, with its own copy of the sample data, and logs them in with one click and no sign-up. Visitors never see each other's changes.
- **QR-DEMO-02 — Realistic sample data:** each sandbox starts with at least 3 Sagas and about 40 Quests, covering every status, every priority, Tasks, Links, and Relations. Due dates are set **relative to the visitor's today**, so there are always overdue, due-today, and upcoming Quests and the Today view is never empty.
- **QR-DEMO-03 — Expiry:** a sandbox is permanently deleted 24 hours after it's created. Returning in the same browser before then resumes it. A banner says it's a demo and when it expires, and offers "Start over" (a fresh sandbox).
- **QR-DEMO-04 — Isolation:** the demo is completely separate from production: separate data, never a copy of production data. In the demo, normal registration, credential changes, and account deletion are turned off.
- **QR-DEMO-05 — Abuse limits:** sandbox creation is rate-limited per IP address (at most 10 per hour), and the number of live sandboxes is capped (e.g. 500). At the cap, visitors see a friendly "try again later" message instead of an error.

### Backups (`BACKUP`)
- **QR-BACKUP-01:** production data is backed up automatically every day, keeping 14 daily and 8 weekly backups, encrypted and stored off the server (NFR-REL-01/03). The restore procedure is documented and rehearsed monthly, and each rehearsal's outcome is recorded.

### Documentation (`DOC`)
- **QR-DOC-01 — README:** what Norn is and why it exists, screenshots or a GIF, a link to the live demo, the tech stack, an architecture diagram, a local quickstart, how to run the tests, and CI status badges.
- **QR-DOC-02 — `docs/`:** this requirements doc, the design doc, architecture decision records (ADRs) for significant decisions, an API reference generated from the contract (QR-TEST-03), and an operations runbook (deploy, rollback, restore, rotate secrets, reset a member's password).
- **QR-DOC-03 [Should] — Workflow:** the branching strategy, commit message convention, and PR template are documented.

## 8. Constraints & assumptions

### Constraints

| ID | Constraint | Why |
|---|---|---|
| C1 | **Stack:** React + TypeScript (dnd-kit for drag and drop), ASP.NET Core (C#), PostgreSQL, Playwright, Testcontainers, Docker, GitHub Actions. | These are the skills this project exists to demonstrate. |
| C2 | **Hosting:** Hostinger. | My chosen provider. |
| C3 | **One developer, part-time.** | Scope must fit; Musts come first (§9). |
| C4 | **As cheap as possible:** target **≤ US$10/month** for hosting and backup storage, plus a domain (~US$10–20/year). One entry-level server runs everything. | Personal project with 1–3 real members. |
| C5 | **Public source code** on GitHub. | It's a resume piece. This makes NFR-SEC-05 critical. |
| C6 | **English only.** | Non-goal; dates are still shown in the member's local format. |

### Assumptions (to verify)

| ID | Assumption | Verify by |
|---|---|---|
| A1 | We'll use a **Hostinger VPS (KVM) plan**, not shared web hosting. Shared hosting can't run an ASP.NET Core API, PostgreSQL, or Docker. | Before the design doc |
| A2 | Hostinger's entry-level VPS plan (about 1 vCPU / 4 GB RAM) can run production, the demo, and their databases at the expected load, within C4's budget. | Check current plan pricing and specs before the design doc; load check before launch |
| A3 | I'll buy a domain and use subdomains for the app and the demo (e.g. `norn.<domain>` and `demo.norn.<domain>`). | Before deploy milestone |
| A4 | A free or nearly free off-server storage tier exists for encrypted backups (a few GB at most). | Before deploy milestone |
| A5 | Expected load: 1–3 real members, plus occasional demo visitors (at most ~10 at the same time). | Revisit if the demo gets traffic |
| A6 | Members use a modern browser with JavaScript enabled. | — |

## 9. Prioritization (MoSCoW)

| Bucket | Requirements |
|---|---|
| **Must** | FR-AUTH-01, 02, 03, 04, 06, 09 · FR-SAGA-01, 02, 03 · FR-QUEST-01, 02, 04, 05, 06, 09 · FR-BOARD-01, 02, 03, 04, 07 · FR-BACKLOG-01, 02, 03, 04 · FR-QUICK-01, 02 · FR-FILTER-01 · FR-TODAY-01, 02, 03 · all NFRs and QRs not marked otherwise |
| **Should** | FR-AUTH-05 · FR-SAGA-04, 05 · FR-QUEST-03, 07, 08, 11, 12, 13 · FR-BOARD-05, 06 · FR-QUICK-03 · FR-FILTER-02, 03 · FR-TODAY-04 · FR-MOBILE-01, 03 · FR-KEYS-01, 02 · NFR-PERF-04 · NFR-REL-05 · QR-TEST-06 · QR-DOC-03 |
| **Could** | FR-AUTH-08 · FR-QUEST-10 · FR-BOARD-08, 09, 10 · FR-BACKLOG-05 · FR-TODAY-05, 06 · FR-MOBILE-02 · FR-HERO-01 |
| **Won't (v1)** | FR-AUTH-07 (email password reset) · FR-MOBILE-04 (add to home screen) · Tasks with their own status or dates (planned for v2) · everything listed in Non-goals (§2) |

**Sanity check:** the Musts alone give a usable, demo-able desktop v1: sign up, create Sagas and Quests, run them across the board and backlog, capture fast, and see Today. All of that is tested, deployed by CI, and backed up.

## 10. Open questions

| # | Question | Status / answer | Decide by |
|---|---|---|---|
| 1 | Should Quests be able to link to other Quests (e.g. "blocks", "relates to"), or only to URLs in v1? | **Resolved:** yes, see FR-QUEST-11. | — |
| 2 | Does every demo visitor share one demo account, or does each visitor get a private sandbox? | **Resolved:** a private sandbox per visitor, see QR-DEMO-01–05. | — |
| 3 | Should Tasks ever get their own status or due date, or stay a simple checklist? | **Resolved:** yes, but in v2. They stay a simple checklist in v1. | — |
| 4 | Password reset needs an email-sending provider. Which one, and is it worth it for v1? | **Resolved:** not in v1. The Operator resets passwords via the runbook (FR-AUTH-09). Revisit if Norn gets more members. | — |
| 5 | What's the monthly budget ceiling? | **Resolved:** as cheap as possible, see C4. | — |
| 6 | Which domain name will the app and demo use? | **Resolved:** `nornboard.tech`, with Norn at the root and the demo at `demo.nornboard.tech` (decision log, 2026-12-13). | Before deploy milestone |
| 7 | Which off-server storage will hold backups, within C4? | **Resolved:** a private Backblaze B2 bucket, through its S3-compatible API. Its free tier covers Norn's size (decision log, 2026-12-16). | Before deploy milestone |
| 8 | For the leveling hero (FR-HERO-01): how many levels and at what totals, where it's shown, and who makes the original artwork for each stage? | **Resolved:** its own Hero tool; 50 levels on a "steady" curve; 11 looks; my artwork. See FR-HERO-01. | — |

## 11. Success criteria

**v1 is done when:**
- [ ] Every Must requirement passes its acceptance criteria, verified by automated tests (QR-TEST-08).
- [ ] I've used Norn as my **only** task tracker for two consecutive weeks.
- [ ] Every Must NFR is verified: accessibility scans clean, performance budgets met, isolation and concurrency tests green.
- [ ] Production and demo are live on HTTPS, deployed by CI from `main`.
- [ ] A restore from backup has been rehearsed successfully and documented.

**Norn is resume-ready when:**
- [ ] A stranger can understand Norn from the README and run it locally within 15 minutes.
- [ ] The demo works in one click on desktop and phone.
- [ ] CI is green, and badges and test reports are publicly visible.
- [ ] The design doc and at least 3 ADRs are published.
- [ ] I've written a short piece on the hardest problem I solved (conflict-safe ordering), suitable for an interview conversation.

---

## Decision log

| Date | Decision | Reason | Kind |
|---|---|---|---|
| 2026-12-02 | Wrote the project goals, users, and glossary. | To solidify the scope of the project. | — |
| 2026-12-02 | Multi-user, with each member's data private. | Makes a public demo safe, and shows real authorization work. | Requirement |
| 2026-12-02 | Log in with email + password, staying logged in across browser restarts. | Simple, with no third-party dependency. *How* sessions work (e.g. cookies) belongs in the design doc. | Requirement |
| 2026-12-02 | Hosting on Hostinger. | Chosen provider. Requires a VPS plan (A1). | Constraint |
| 2026-12-02 | Reorders are never silently lost across tabs or devices (FR-BOARD-07, NFR-DATA-01/02). | Trust (G5). The *approach* (fractional ranking + optimistic concurrency) is a design decision, recorded in the design doc. | Requirement |
| 2026-12-02 | Hierarchy is Saga → Quest → Task, and Quests are the board cards. | One kind of thing has a status and a position, which keeps the board simple. | Requirement |
| 2026-12-02 | Quick add puts Quests in the Backlog by default. | Capture shouldn't mean commitment; keeps the board focused (G4). | Requirement |
| 2026-12-02 | A Saga's key can't change after creation. | Quest IDs stay stable wherever I've referenced them. | Requirement |
| 2026-12-02 | Finishing every Task doesn't move a Quest to Urd automatically. | Done is a deliberate decision; avoids surprise moves. | Requirement |
| 2026-12-02 | Four priority levels: Urgent, High, Medium (default), Low. | Enough to rank work; fewer choices for one person than Jira's five. | Requirement |
| 2026-12-03 | Quests can relate to other Quests (blocks / relates to). | Shows what's holding work up; feels like a real issue tracker. | Requirement |
| 2026-12-03 | The demo gives each visitor a private, 24-hour sandbox. | An interviewer always gets a clean, populated demo that nobody else can have vandalized. | Requirement |
| 2026-12-03 | No email password reset in v1; the Operator resets passwords via the runbook. | With 1–3 real members, an email provider isn't worth the cost and setup. | Requirement |
| 2026-12-03 | Budget is as low as possible (≤ US$10/month plus a domain). | Only 1–3 real members. | Constraint |
| 2026-12-03 | Tasks get their own status/dates in v2, not v1. | Keeps v1 scope tight. | Requirement |
| 2026-12-04 | Visual direction approved on the design board: dark, clean, Nordic, inspired by fantasy-RPG menus, all assets original. | Matches the "clean, simple, dark, fun" brief while staying accessible. | Design |
| 2026-12-04 | Added three "fun" extras as **Could**: Saga progress bar (FR-BOARD-08), "Quest complete" moment (FR-BOARD-09), Old Norse day name (FR-TODAY-06). | They came up during design. Recording them keeps scope controlled: they're built only after every Must and Should. | Requirement |
| 2026-12-04 | **Desktop-first.** The phone Musts drop (FR-MOBILE-01/03 → Should, 02 → Could, 04 → Won't). Performance, layout, and E2E targets are now desktop. Added keyboard shortcuts (FR-KEYS-01/02), the detail side panel (FR-QUEST-12), and multi-select (FR-BOARD-10). | Norn will mostly be used at a desk. The phone stays *usable* because reviewers often open demo links on a phone. The effort saved goes where desktop users notice it. | Requirement |
| 2026-12-10 | Built the three "fun" Coulds early, before M2: Saga progress bar (FR-BOARD-08), "Quest complete" moment (FR-BOARD-09), Old Norse day name (FR-TODAY-06). Their on/off switch waits for the profile settings page (FR-AUTH-06, M4). | My choice: they make the board feel rewarding, and they were small (about an hour or two). | Priority |
| 2026-12-11 | Built the Manage Sagas page (FR-SAGA-03–05). In the UI, archiving a Saga is called **"Mark as completed"** and archived Sagas are listed as **Completed**. Delete is allowed on any Saga, active or completed, behind the type-the-name confirmation. | "Completed" matches how I think about finished Sagas; the confirmation makes deleting deliberate without forcing an extra step. | Requirement |
| 2026-12-11 | **Sign-up is invite-only.** The register form needs an invite code set on the server (`Registration__InviteCode`); with none set, sign-up is closed. Added before going online, together with per-IP rate limits, a common-password check, and persisted cookie-encryption keys. | Norn is for me and one or two others, so open sign-up is only a risk: it would let bots create accounts. | Requirement |
| 2026-12-12 | Added a leveling hero as **Could** (FR-HERO-01): a character picture that upgrades as Quests and Sagas are completed, with the totals shown beside it. | My idea, a reward that spans every Saga. Recorded now so it isn't lost; like the other fun extras, it's built after every Must and Should. | Requirement |
| 2026-12-12 | Built the leveling hero early (FR-HERO-01): a Hero tool with the portrait, level, rank, totals, XP bar and ranks ladder, plus a "Level up" notice. Members choose a male or female hero; both share levels. Its on/off switch waits for the profile settings page (FR-AUTH-06, M4). | I had time and the artwork ready; it's self-contained (one table, one endpoint, one page). | Priority |
| 2026-12-12 | Built Tasks (FR-QUEST-06) ahead of M3: add, rename, check, reorder and delete in the Quest drawer, with "2/5" on the card. Row locking and rank rebalancing for Tasks come with the rest of design §7 in M3. | I wanted checklists on Quests now; the feature is small and was already fully designed. | Priority |
| 2026-12-13 | The VPS is a Hostinger KVM 1 running Ubuntu 24.04 LTS. Root logs in with a strong random password, **not SSH keys**, guarded by fail2ban and SSH try limits. No paid Hostinger backups, because restic off-site backups cover the data (QR-BACKUP-01). | I don't want a private key file on my Mac, and my 1Password version can't hold SSH keys. A random 24+ character password plus fail2ban makes guessing impractical. Deploys need no key at all: the server pulls them (see the pull-deploy row). | Constraint |
| 2026-12-13 | Domain: **nornboard.tech** (resolves open question 6). Norn is served at the root and the demo at `demo.nornboard.tech`, instead of `norn.<domain>`. | I wanted a name that's specific to Norn rather than my own name. Hostinger's free domain claim offered only .tech and .cloud. If the renewal price is too high, I can move to a .com before then: it's a DNS record and one setting. | Constraint |
| 2026-12-13 | Deploys are **pulled by the server**, not pushed over SSH. CI publishes images to GHCR, and a timer on the VPS deploys new builds within a minute. | It needs no deploy key, which fits the password-only server, and GitHub never gets access to the server. The cost is up to a minute's delay. | Architecture |
| 2026-12-16 | Nightly backups go to a private **Backblaze B2** bucket using restic. A timer on the server runs them, not a `backup` container. Each new backup is test-restored once by the install script, then monthly. | B2 offers S3 compatibility and a free tier, which is ample for a few MB of data. restic encrypts on the server, so B2 only ever sees ciphertext. A timer matches the deploy timer, needs no cron in a container, and its logs are in one place. | Architecture |
| 2026-12-16 | Built the Operator password reset (FR-AUTH-09) as a `reset-password` command in the API image, plus `POST /auth/change-password` and a change-password page. Until the new password is chosen, the API itself refuses everything but `/auth/*`. | Uses ASP.NET Identity's own password, lockout, and security-stamp calls, so no database edits by hand. Enforcing it in the API (not only the web app) means a temporary password can't be used to read data. | Security |
| 2026-12-17 | Built conflict-safe moves and edits (FR-BOARD-07, NFR-DATA-01/02) as design §7 describes: versions from `xmin` in `If-Match`, row locks in ID order, anchoring on the card above, renumbering past 32 characters. The tests were written first and seen failing. | A second tab's drop into the same gap returned 409 instead of landing. 250 new Quests made 42-character keys, heading for a hard failure at the column's 64-character limit. | Architecture |
| 2026-12-17 | Built the Backlog (FR-BACKLOG-01–04) as a fold-away column left of Skuld, not a separate page. It is folded to a slim strip with a count by default and remembers when it's open. It uses the board's conflict-safe move endpoint. | A separate page behind the top bar's arrows was tried first and proved hard to find. A column lets Quests be dragged straight onto the board, and folding it keeps the board focused when the backlog grows. | Requirement |
| 2026-12-17 | Added the Quest Log (FR-QUEST-13, Should): an automatic history of each Quest plus the member's own notes. It's scheduled first in M4, straight after M3. | Asked for while using the board. Knowing when a Quest started and how long it sat is useful day to day, and it fits the Urd theme ("what has been"). Notes make it a journal as well as a record. | Requirement |
| 2026-12-17 | Made Task changes conflict-safe (FR-QUEST-06, NFR-DATA-02). Every change locks the Quest's row, moves anchor on the Task above, long keys are renumbered, and refused changes say why. | Finishes the "Tasks" part of M3. Two tabs editing the same checklist could clash on the same order key, and the 50-Task limit could be passed by adds arriving together. | Requirement |
| 2026-12-17 | Moved the Backlog back to its own page behind the ◁ BOARD ▷ arrows, replacing the fold-away column. Until the arrows are first used, ▷ nudges and names "Backlog". Hovering an arrow names its view, and views slide in from the side clicked. | After living with the column, and trying a panel opened from the top bar, the board looked best as its original three columns. The page was only hard to find, and the animation fixes that without changing the look. | Requirement |
| 2026-12-18 | Built the Quest Log (FR-QUEST-13) at the end of M3 rather than the start of M4. Quick changes merge only when nothing else happened in between. | Asked for again once Tasks were safe. The merge rule keeps a Quest that was committed, worked on and completed within a minute as three steps, not one. | Requirement |
| 2026-12-18 | Cards show their due state (overdue, today, soon), how long they have sat in their column, and their note count (FR-BOARD-01, FR-QUEST-05, FR-QUEST-13). | With the Quest Log in place, a card can say at a glance what is late and what is stuck without being opened. Tried as a prototype on a demo board first. Time in column is left blank for Quests older than the log rather than guessed. | Requirement |
| 2026-12-28 | Built the Today view (FR-TODAY-01–04) as its own tool, first in the tool bar, and Norn opens on it. Overdue is ordered by due date first, the other groups by priority first. Backlog Quests with a due date count too. The Quest Board tool still opens the Saga used last. | FR-TODAY-01 gave two different orders for Overdue; oldest first shows what has waited longest. A deadline matters whether or not the Quest is on the board yet. | Requirement |
| 2026-12-28 | Built Quick add (FR-QUICK-01, 02): a button at the top of the tool bar, or `Q`. A half-typed title is kept when it closes. The shorthand (FR-QUICK-03) waits. | A title alone is enough to capture a thought, and priority and due date are one click away in the Quest. Keeping the draft means Escape never loses one. | Requirement |
| 2026-12-28 | Built profile settings (FR-AUTH-06): display name, time zone, and switches for the progress bar, "Quest complete" and the hero. The Old Norse day name has no switch. | The switches were promised when those extras were built early. The hero keeps earning levels while it's off, so nothing is lost by hiding it. No criterion asks for a day name switch. | Requirement |
| 2026-12-28 | Built filters (FR-FILTER-01) and kept them in the address (FR-FILTER-03). "Due this week" means today and the next 7 days. A done Quest never matches a due date filter. | A calendar week would show almost nothing on a Sunday, and 7 days matches "Coming up" (FR-TODAY-05). Done Quests are never due (FR-QUEST-05). Putting filters in the address from the start was less work than adding it later. | Requirement |
| 2026-12-29 | Built the browser and accessibility tests (QR-TEST-04, 05). They run the production images, and no build is deployed unless they pass. | The production build has rules development doesn't, such as its security headers. The first run found bugs that only a real browser or the production build shows. | Requirement |
| 2026-12-29 | Built the contract check (QR-TEST-03). The web app's types come from the API's own description, and every response in the API tests is checked against it. This completes M3. | The web app's types were written by hand, so the two could drift apart unnoticed. Now a mismatch fails the PR. | Requirement |
| 2026-12-30 | Closing the Quest window with unsaved edits asks first, and a failed save keeps the edits on screen with a message, instead of reverting to what's saved (NFR-DATA-03). | A walkthrough found both losing work silently. For typed text, reverting would throw away the thing worth keeping; a moved card still reverts. | Requirement |
