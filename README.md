# Meet-Space — System Analysis

> Video-conferencing backend: scheduling, waiting room, real-time chat, recording, analytics and administration — built on NestJS, MongoDB, Redis and LiveKit.

|                   |                                                                                  |
| ----------------- | -------------------------------------------------------------------------------- |
| **Document type** | System analysis (requirements, domain model, architecture, security, operations) |
| **Version**       | 1.0                                                                              |
| **Last updated**  | 2026-12-14                                                                       |
| **System**        | Meet-Space API (backend only; client applications are out of scope)              |

## Table of contents

1. [Introduction](#1-introduction)
2. [Business context](#2-business-context)
3. [Actors and roles](#3-actors-and-roles)
4. [Scope](#4-scope)
5. [Assumptions, constraints, dependencies](#5-assumptions-constraints-dependencies)
6. [Functional requirements](#6-functional-requirements)
7. [Non-functional requirements](#7-non-functional-requirements)
8. [Business rules and limits](#8-business-rules-and-limits)
9. [Use cases](#9-use-cases)
10. [Domain model](#10-domain-model)
11. [Architecture](#11-architecture)
12. [Key flows](#12-key-flows)
13. [Interfaces](#13-interfaces)
14. [Security analysis](#14-security-analysis)
15. [Reliability and failure modes](#15-reliability-and-failure-modes)
16. [Data lifecycle and retention](#16-data-lifecycle-and-retention)
17. [Observability and operations](#17-observability-and-operations)
18. [Testing strategy](#18-testing-strategy)
19. [Risks, limitations, future work](#19-risks-limitations-future-work)
20. [Glossary](#20-glossary)

- [Appendix A — Configuration](#appendix-a--configuration)
- [Appendix B — Repository structure](#appendix-b--repository-structure)

---

## 1. Introduction

### 1.1 Purpose

This document analyses the Meet-Space backend: what it must do (functional requirements), how well it must do it (non-functional requirements), the domain it models, the architecture that realises it, and the security, reliability and operational decisions behind it.

### 1.2 Audience

Developers, reviewers, DevOps, and anyone evaluating the system design.

### 1.3 Conventions

| Legend        | Meaning                                                   |
| ------------- | --------------------------------------------------------- |
| **M / S / C** | MoSCoW priority: Must / Should / Could                    |
| ✅            | Implemented                                               |
| 🟡            | Partially implemented                                     |
| 🎯            | Target — defined but **not yet validated by measurement** |
| 🔲            | Planned / not implemented                                 |

Requirement IDs are stable: `FR-<AREA>-nn` for functional, `NFR-<AREA>-nn` for non-functional.

---

## 2. Business context

### 2.1 Problem statement

Teams need to run online meetings they control: schedule them (including recurring ones), invite people, admit them safely, talk and chat in real time, optionally record, and review what happened — without handing the data to a third party. Existing hosted products are either closed or expensive to embed; self-hosting the media plane is feasible with an open-source SFU (LiveKit) but still requires a control plane that owns **identity, authorization, meeting lifecycle, moderation and data**.

### 2.2 Goals

| #   | Goal                                               | Success indicator                                                                     |
| --- | -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| G1  | Run secure meetings with host-controlled admission | Only admitted users receive media tokens; removed users cannot return                 |
| G2  | Minimise operational surprise                      | Every state transition is atomic and idempotent; background jobs repair missed events |
| G3  | Protect privacy                                    | Retention limits, erasure pipeline, admin cannot read content                         |
| G4  | Be operable by one engineer                        | One-command deployment, health checks, fail-fast configuration, backups               |
| G5  | Scale horizontally at the API tier                 | Stateless instances behind nginx; no sticky sessions                                  |

### 2.3 Stakeholders

| Stakeholder    | Interest                                                            |
| -------------- | ------------------------------------------------------------------- |
| Hosts          | Easy scheduling, control over who joins, recording, reports         |
| Participants   | Fast, safe joining; chat and reactions; access to shared recordings |
| Administrators | Oversight, abuse handling, platform health                          |
| Operators      | Deployability, monitoring, recoverability                           |
| Data subjects  | Privacy, retention, erasure                                         |

---

## 3. Actors and roles

### 3.1 Actors

| Actor                     | Description                                                       |
| ------------------------- | ----------------------------------------------------------------- |
| **Visitor**               | Unauthenticated caller (can register, log in, reset password)     |
| **User**                  | Authenticated account (platform role `USER`)                      |
| **Host**                  | The user who owns a meeting                                       |
| **Co-host**               | A participant promoted by the host (max 10 per meeting)           |
| **Participant**           | An admitted user in a meeting                                     |
| **Invitee**               | A user (or email) invited to a meeting or series                  |
| **Administrator**         | Platform role `ADMIN` (created only via seed script)              |
| **System**                | Schedulers, sweepers, webhook handlers (acts without a user)      |
| **LiveKit / Egress**      | Media server and recorder (external, trusted via signed webhooks) |
| **S3-compatible storage** | Recording files                                                   |
| **SMTP provider**         | Transactional email                                               |

### 3.2 Platform roles and meeting roles

- **Platform role** (per account): `USER`, `ADMIN`. Account status: `ACTIVE`, `SUSPENDED`; deleted accounts are anonymised.
- **Meeting role** (per meeting): `HOST`, `CO_HOST`, `PARTICIPANT`.

### 3.3 Permission matrix

| Capability                                         | Visitor |     User     |       Participant       |      Co-host      |        Host        |             Admin              |
| -------------------------------------------------- | :-----: | :----------: | :---------------------: | :---------------: | :----------------: | :----------------------------: |
| Register / log in / reset password                 |    ✔    |      ✔       |            ✔            |         ✔         |         ✔          |               ✔                |
| Look up a meeting by code (limited data)           |    —    |      ✔       |            ✔            |         ✔         |         ✔          |               ✔                |
| Create / edit / start / end / cancel own meeting   |    —    |      —       |            —            |         —         |         ✔          |               —                |
| Join a live meeting                                |    —    |      ✔       |            ✔            |         ✔         |         ✔          |               ✔                |
| See waiting list, admit, deny                      |    —    |      —       |            —            |         ✔         |         ✔          |               —                |
| Remove a participant                               |    —    |      —       |            —            | participants only |  anyone but self   |               —                |
| Change participant role                            |    —    |      —       |            —            |         —         |         ✔          |               —                |
| Start / stop recording (if allowed)                |    —    |      —       |            —            |         ✔         |         ✔          |               —                |
| View / download recording                          |    —    |      —       |        if shared        |         —         |         ✔          |   metadata only, no download   |
| Delete a recording                                 |    —    |      —       |            —            |         —         |         ✔          |               ✔                |
| Send chat / reactions / raise hand                 |    —    |      —       |            ✔            |         ✔         |         ✔          |               —                |
| Delete a chat message                              |    —    |      —       |           own           |    any public     |     any public     |               —                |
| Read a private (DM) message                        |    —    |      —       | sender / recipient only |         —         |         —          |        — (nobody else)         |
| Invite people, manage invitations                  |    —    |      —       |            —            |         —         | ✔ (verified email) |               —                |
| Meeting history, attendance report, CSV            |    —    | own attended |            —            |         —         |    own meetings    |               —                |
| Personal analytics                                 |    —    |      ✔       |            —            |         —         |         ✔          |               ✔                |
| Meeting activity log                               |    —    |      —       |            —            |         —         |    own meeting     |              all               |
| Force-end any live meeting, suspend / delete users |    —    |      —       |            —            |         —         |         —          | ✔ (never other admins or self) |
| Platform dashboard, health details                 |    —    |      —       |            —            |         —         |         —          |               ✔                |

---

## 4. Scope

### 4.1 In scope

Accounts and sessions · meetings and lifecycle · recurring series · invitations · participants and waiting room · real-time chat, reactions and raised hands · recording (LiveKit Egress → S3) · presence tracking from LiveKit webhooks · history and attendance reports · analytics · activity (audit) logs · administration · account deletion and cleanup · health checks, Docker, nginx deployment.

### 4.2 Out of scope (this version)

Client applications · guest (anonymous) access · billing/payments · organisations/workspaces · end-to-end encryption · live captions/transcription · breakout rooms · host-side forced mute / camera-off · meeting lock · screen-share permissions · push notifications · SSO/OAuth · TURN server · multi-region deployment.

### 4.3 Deferred features

Refresh tokens (access tokens currently last 1 hour) · email verification enforcement at login · MFA · data export for subjects · OpenAPI documentation · integration and load test suites.

---

## 5. Assumptions, constraints, dependencies

### 5.1 Assumptions

- Clients use LiveKit client SDKs and Socket.IO with **WebSocket transport only**.
- A reverse proxy (nginx) terminates TLS and is the only public entry for the API.
- Hosts who invite others have a verified email address.
- The deployer is responsible for lawful recording (consent, notices); the system provides real-time recording notification.
- Time-sensitive features use IANA time zones; stored timestamps are UTC.

### 5.2 Constraints

| Constraint | Detail                                                               |
| ---------- | -------------------------------------------------------------------- |
| Runtime    | Node.js 22, TypeScript, NestJS                                       |
| Databases  | MongoDB 7 (replica set), Redis 7 with `noeviction`                   |
| Media      | LiveKit server + Egress; UDP `7882` and TCP `7881` must be reachable |
| Topology   | Single host by default (no HA)                                       |
| Egress     | Needs `SYS_ADMIN` capability and substantial CPU                     |
| Passwords  | bcrypt truncates at 72 **bytes**                                     |

### 5.3 External dependencies

| Dependency            | Used for                                                                                                | If unavailable                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| MongoDB               | All persistent data                                                                                     | System not ready (503)                           |
| Redis                 | Revocation checks, queues, rate limits, real-time state, Socket.IO pub/sub, LiveKit/Egress coordination | System not ready; real-time degraded             |
| LiveKit               | Rooms, media tokens, moderation                                                                         | Start/end/join-token return 503; other APIs work |
| Egress                | Recording                                                                                               | Recording fails; rest works                      |
| S3-compatible storage | Recordings                                                                                              | Recording/download/delete fail (retried)         |
| SMTP                  | Notifications                                                                                           | Queued with retries; core flows unaffected       |

---

## 6. Functional requirements

### 6.1 Authentication and sessions (`auth`)

| ID         | Requirement                                                                                                                                                                                                   | Pri |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-: |
| FR-AUTH-01 | A visitor can register with first name, last name, email, password (8–72 chars, ≥1 letter and ≥1 digit) and an optional IANA time zone. The role is always `USER`; unknown fields are rejected.               |  M  |
| FR-AUTH-02 | Emails are unique case-insensitively; duplicates (including concurrent requests) are rejected with 409.                                                                                                       |  M  |
| FR-AUTH-03 | A user can log in with email and password and receives an access token (JWT, 1 h by default) and a public profile; `lastLoginAt` is updated.                                                                  |  M  |
| FR-AUTH-04 | Unknown email and wrong password are indistinguishable (same message, comparable timing). A suspended account gets 403 only **after** the password is verified.                                               |  M  |
| FR-AUTH-05 | Logout revokes the current token; logout-all revokes every session of the user.                                                                                                                               |  M  |
| FR-AUTH-06 | Forgot-password always returns the same response; at most one reset email per account per 60 s; the token expires in 15 min, is stored hashed, is single-use, and a new request invalidates the previous one. |  M  |
| FR-AUTH-07 | Reset-password validates the token before hashing, consumes it atomically, revokes all sessions, and sends a "password changed" email.                                                                        |  M  |
| FR-AUTH-08 | A welcome email is queued on registration; failure to queue does not fail registration.                                                                                                                       |  S  |

### 6.2 Users and profile (`users`)

| ID        | Requirement                                                                                                                                                                          | Pri |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :-: |
| FR-USR-01 | A user can read and update their own profile (name, time zone, etc.).                                                                                                                |  M  |
| FR-USR-02 | A user can change their password (current password required); other sessions are revoked and a new token is issued.                                                                  |  M  |
| FR-USR-03 | A user can request an email-verification link and verify with a single-use, time-limited token. Verification is required to invite others and for email-based invitation matching.   |  S  |
| FR-USR-04 | A user can delete their own account with password confirmation (see §6.15).                                                                                                          |  M  |
| FR-USR-05 | An admin can list/search/filter users, view one, suspend or reactivate (never self or another admin), view an activity overview, revoke sessions, and delete an account (see §6.14). |  M  |

### 6.3 Meetings (`meetings`)

| ID        | Requirement                                                                                                                                                                                                                                    | Pri |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-: |
| FR-MTG-01 | A user can create a meeting: title (≤200), description (≤2000), optional schedule, and settings (waiting room, mute on entry, chat, recording allowed, max participants 2–100). Without a schedule the meeting starts when the host starts it. |  M  |
| FR-MTG-02 | Each meeting gets a unique, unguessable, crypto-random code (`abc-defg-hij`).                                                                                                                                                                  |  M  |
| FR-MTG-03 | Any authenticated user can look up a meeting by code and receives limited data only (title, host name, status, start time, waiting-room flag), rate-limited.                                                                                   |  M  |
| FR-MTG-04 | Lifecycle: `SCHEDULED → LIVE → ENDED`, `SCHEDULED → CANCELLED`, `SCHEDULED → MISSED` (system). Each transition is atomic and conditional on the current state; `start`, `end`, `cancel` are idempotent.                                        |  M  |
| FR-MTG-05 | Starting creates the LiveKit room (capacity, empty timeout) **before** marking the meeting `LIVE`; if the room cannot be created the meeting stays `SCHEDULED` (503).                                                                          |  M  |
| FR-MTG-06 | Ending marks the meeting `ENDED`, then deletes the room (disconnecting everyone). The meeting also ends automatically when LiveKit reports the room finished, and a sweeper ends meetings that stay live over 12 h.                            |  M  |
| FR-MTG-07 | Editing: all fields while `SCHEDULED`; while `LIVE` only title, description and in-meeting settings (not schedule or capacity). Settings update field-by-field. `ENDED`/`CANCELLED`/`MISSED` are read-only.                                    |  M  |
| FR-MTG-08 | A host can list their meetings with status/date filters and pagination.                                                                                                                                                                        |  M  |
| FR-MTG-09 | A host may have at most 50 active standalone meetings (series occurrences are excluded).                                                                                                                                                       |  S  |
| FR-MTG-10 | Another user's meeting is reported as not found (404), never forbidden.                                                                                                                                                                        |  M  |
| FR-MTG-11 | The host and invitees can download an `.ics` calendar file; its `SEQUENCE` increases on every schedule change.                                                                                                                                 |  S  |

### 6.4 Participants and waiting room (`participants`, `waiting-room`)

| ID        | Requirement                                                                                                                                                                                                                                                                    | Pri |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :-: |
| FR-PRT-01 | Joining by code is allowed only while the meeting is `LIVE` (`SCHEDULED` → 409 "not started", closed → 410).                                                                                                                                                                   |  M  |
| FR-PRT-02 | The host is admitted immediately. Others are admitted immediately if the waiting room is off, they are invited, or they were admitted before; otherwise they enter `WAITING`.                                                                                                  |  M  |
| FR-PRT-03 | Participant states: `WAITING`, `ADMITTED`, `LEFT`, `DENIED`, `REMOVED`. `DENIED`/`REMOVED` users are blocked until a moderator admits them again.                                                                                                                              |  M  |
| FR-PRT-04 | Admitted participants receive a short-lived LiveKit token (default 10 min). Identity is the user id; nobody receives room-admin grants; reconnection uses a token endpoint that re-checks status.                                                                              |  M  |
| FR-PRT-05 | Moderators (host, co-host) can list participants, admit, admit-all and deny. The host can remove anyone but self; a co-host can remove only plain participants. Only the host changes roles (max 10 co-hosts). Removal disconnects the user from media and real-time channels. |  M  |
| FR-PRT-06 | A waiting user polls a status endpoint that doubles as a heartbeat; entries silent for over 45 s are hidden from moderators; at most 200 waiting users per meeting.                                                                                                            |  M  |
| FR-PRT-07 | A participant can leave (idempotent).                                                                                                                                                                                                                                          |  M  |
| FR-PRT-08 | Any admitted participant can see who the host and co-hosts are.                                                                                                                                                                                                                |  S  |
| FR-PRT-09 | Real-time waiting room: requests are pushed to moderators; admission/denial is pushed to the waiting user; turning the waiting room off during a meeting admits everyone waiting.                                                                                              |  S  |
| FR-PRT-10 | Presence comes from LiveKit webhooks: connected state, first join, total seconds. Users connecting to LiveKit without being `ADMITTED` are disconnected; rooms of closed meetings are deleted.                                                                                 |  M  |

### 6.5 Invitations (`invitations`)

| ID        | Requirement                                                                                                                                                                        | Pri |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-: |
| FR-INV-01 | A host (with verified email) can invite up to 50 emails per request, 100 per meeting, with an optional message (≤500). Duplicates and the host's own email are handled gracefully. |  M  |
| FR-INV-02 | An invitation email contains the join link. Responses never reveal whether an email has an account.                                                                                |  M  |
| FR-INV-03 | An invitee (matched by user id, or by **verified** email) skips the waiting room. A removed or denied user stays blocked.                                                          |  M  |
| FR-INV-04 | A host can revoke and resend (max 5 sends, 5 min cool-down); re-inviting a revoked email reactivates it.                                                                           |  S  |
| FR-INV-05 | A user can list their pending invitations for upcoming/live meetings.                                                                                                              |  S  |
| FR-INV-06 | Invitations are deleted automatically 90 days after the meeting closes.                                                                                                            |  M  |

### 6.6 Scheduling (`scheduling`)

| ID        | Requirement                                                                                                                                   | Pri |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------- | :-: |
| FR-SCH-01 | A reminder is sent 15 min before start to the host and active invitees, once per recipient.                                                   |  S  |
| FR-SCH-02 | Schedule changes notify invitees once per recipient per version, debounced by 1 min so rapid edits produce one email; reminders are re-armed. |  S  |
| FR-SCH-03 | Cancellation notifies each active invitee once.                                                                                               |  S  |
| FR-SCH-04 | Housekeeping marks `SCHEDULED` meetings as `MISSED` when more than 24 h past their end (or unscheduled for 7 days).                           |  S  |

### 6.7 Recurring series (`scheduling/series`)

| ID        | Requirement                                                                                                                                                                                                                                      | Pri |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :-: |
| FR-SER-01 | A host can create a series: daily, weekly (chosen weekdays) or monthly (day-of-month clamped to short months), interval 1–12, ending by date or count (≤200), spanning ≤3 years, in a given time zone (wall-clock time is preserved across DST). |  S  |
| FR-SER-02 | Occurrences are generated idempotently on a rolling 30-day horizon; each occurrence is an ordinary meeting.                                                                                                                                      |  S  |
| FR-SER-03 | Series invitees receive **one** email and an invitation on every occurrence (existing and future).                                                                                                                                               |  S  |
| FR-SER-04 | Updating a series (title, description, start time, duration, settings) applies to future occurrences that were not edited individually; a time change sends one email.                                                                           |  S  |
| FR-SER-05 | Cancelling a series cancels upcoming occurrences with one email; a live occurrence continues.                                                                                                                                                    |  S  |
| FR-SER-06 | A host may have at most 10 active series; finished series become `COMPLETED`.                                                                                                                                                                    |  C  |

### 6.8 Real-time chat (`chat`, `realtime`)

| ID        | Requirement                                                                                                                                                                                                         | Pri |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-: |
| FR-CHT-01 | Admitted participants can send public or private (direct) text messages (≤2000 chars) in a live meeting; control and bidirectional-override characters are stripped.                                                |  M  |
| FR-CHT-02 | `chatEnabled` is enforced server-side; changes are broadcast to the room immediately.                                                                                                                               |  M  |
| FR-CHT-03 | Messages persist. History is paginated by cursor (newest first); a participant sees public messages only from their admission onward, plus their own direct messages. The host cannot read others' direct messages. |  M  |
| FR-CHT-04 | Sending is idempotent through a client message id (retries do not duplicate).                                                                                                                                       |  S  |
| FR-CHT-05 | A sender can delete their message; host/co-host can delete any **public** message. Deletion erases content and is broadcast.                                                                                        |  M  |
| FR-CHT-06 | Chat is rate-limited per user per meeting (10 messages / 10 s).                                                                                                                                                     |  M  |

### 6.9 Reactions and raised hands (`reactions`)

| ID        | Requirement                                                                                                                                                                         | Pri |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-: |
| FR-RCT-01 | Participants can send one of six ephemeral reactions, broadcast to the room (rate-limited 5 / 5 s) and counted.                                                                     |  S  |
| FR-RCT-02 | Participants can raise/lower a hand; hands form an ordered queue (max 100) that survives reconnection; moderators can lower others'; hands clear on removal, leave and meeting end. |  S  |
| FR-RCT-03 | Counters are saved as a summary when the meeting ends; the host can read it.                                                                                                        |  C  |

### 6.10 Recording (`recordings`)

| ID        | Requirement                                                                                                                                                                                                  | Pri |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :-: |
| FR-REC-01 | Host or co-host can start/stop a recording only if the meeting is `LIVE` and `recordingAllowed` is on; one active recording per meeting; at most 100 stored recordings per host.                             |  S  |
| FR-REC-02 | Everyone in the room is notified in real time when recording starts/stops, and a user joining later sees the state on join.                                                                                  |  M  |
| FR-REC-03 | Recording runs in LiveKit Egress (room composite, 720p) and is uploaded straight to an S3-compatible bucket under a server-chosen key.                                                                       |  S  |
| FR-REC-04 | Recording stops automatically when the meeting ends or `recordingAllowed` is switched off.                                                                                                                   |  M  |
| FR-REC-05 | The host always has access; participants only if the recording is shared and they were admitted (not removed/denied). Downloads use signed URLs valid 10 min; the host gets an email when the file is ready. |  S  |
| FR-REC-06 | Recordings are deleted by the host, by an admin, or automatically after the retention period (30 days by default).                                                                                           |  S  |

### 6.11 Meeting history (`meeting-history`)

| ID        | Requirement                                                                                                                                                | Pri |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | :-: |
| FR-HIS-01 | A user can list ended meetings they hosted and ended meetings they attended, with date/title (and series) filters.                                         |  S  |
| FR-HIS-02 | Meeting detail shows a full summary to the host (participants, public-message count, reactions, recordings, invitations) and a personal view to attendees. |  S  |
| FR-HIS-03 | The host can view an attendance report and export it as CSV (no emails; formula-injection safe; Excel-friendly UTF-8).                                     |  S  |

### 6.12 Reports (`reports`)

| ID        | Requirement                                                                                                                                                    | Pri |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-: |
| FR-RPT-01 | Host analytics for a period grouped by day/week/month in the user's time zone, with empty periods zero-filled, weekday/hour distribution and top participants. |  C  |
| FR-RPT-02 | Attendee analytics (meetings, hours attended, distinct hosts).                                                                                                 |  C  |
| FR-RPT-03 | Admin dashboard: users, meetings, top hosts, recordings, items needing attention; cached for 5 min.                                                            |  C  |

### 6.13 Activity logs (`activity-logs`)

| ID        | Requirement                                                                                                                                                                                                                                                         | Pri |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-: |
| FR-ACT-01 | Moderation and administrative actions are recorded (who, what, target, meeting, metadata) — meeting start/end/cancel, admit/deny/remove/role change, moderator chat deletion, recording lifecycle and download links, user suspension, account deletion, force-end. |  S  |
| FR-ACT-02 | A host can read the log of their own meeting (admin actions appear as "Administrator"); an admin can query everything with filters.                                                                                                                                 |  S  |
| FR-ACT-03 | Records are immutable and expire after the retention period (365 days by default).                                                                                                                                                                                  |  S  |

### 6.14 Administration (`admin`)

| ID        | Requirement                                                                                                         | Pri |
| --------- | ------------------------------------------------------------------------------------------------------------------- | :-: |
| FR-ADM-01 | Admin can list and filter all meetings and see aggregate activity (counts only — never chat content or recordings). |  S  |
| FR-ADM-02 | Admin can force-end a live meeting and cancel a scheduled one.                                                      |  S  |
| FR-ADM-03 | Admin can list recording metadata and delete a recording; downloading is not possible.                              |  S  |
| FR-ADM-04 | Admin can inspect and retry stuck account-deletion cleanups.                                                        |  S  |
| FR-ADM-05 | Admin cannot act on themselves or other admins; there is no API to create or change admin roles.                    |  M  |

### 6.15 Account deletion (`account-cleanup`)

| ID        | Requirement                                                                                                                                                                                                                          | Pri |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :-: |
| FR-ACC-01 | Deletion is refused while the user hosts a live meeting.                                                                                                                                                                             |  M  |
| FR-ACC-02 | Before deleting: upcoming meetings and series are cancelled with invitee notifications; invitations to/from the user are removed.                                                                                                    |  M  |
| FR-ACC-03 | The account is anonymised and all sessions are revoked.                                                                                                                                                                              |  M  |
| FR-ACC-04 | In the background and resumable: release the user from open meetings, erase their chat messages, delete their recording files, clear descriptions. Progress is tracked per step with retries, a sweeper and an admin-visible record. |  M  |

### 6.16 Platform and operations

| ID        | Requirement                                                                                                                                                     | Pri |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-: |
| FR-OPS-01 | `GET /health` (liveness), `/health/ready` (Mongo primary + Redis; flips to 503 on shutdown), `/health/details` (admin: LiveKit, Egress, storage, queue counts). |  M  |
| FR-OPS-02 | Every error uses one JSON shape with a machine `code` and a `requestId`.                                                                                        |  M  |
| FR-OPS-03 | The first administrator is created by an idempotent seed command.                                                                                               |  M  |
| FR-OPS-04 | LiveKit webhooks are accepted only with a valid signature on the raw body.                                                                                      |  M  |

---

## 7. Non-functional requirements

### 7.1 Security

| ID         | Requirement                 | Mechanism                                                                                                                                    |                 Status                 |
| ---------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------: |
| NFR-SEC-01 | Credential storage          | bcrypt cost 12; hash never selected by default; never logged                                                                                 |                   ✅                   |
| NFR-SEC-02 | Token integrity             | JWT HS256 pinned for sign **and** verify; `JWT_SECRET` ≥ 32 chars enforced at boot                                                           |                   ✅                   |
| NFR-SEC-03 | Session revocation          | Per-token blacklist + per-user "valid-after" cutoff in Redis; HTTP immediate, WebSocket ≤ 30 s                                               |                   ✅                   |
| NFR-SEC-04 | Anti-enumeration            | Dummy bcrypt compare, uniform forgot-password and invitation responses                                                                       |                   ✅                   |
| NFR-SEC-05 | Authorization               | Platform RBAC + meeting roles; ownership embedded in queries; foreign resources → 404                                                        |                   ✅                   |
| NFR-SEC-06 | Input validation            | Whitelist + reject unknown fields, UUID pipes, enum checks, regex escaping, body limits (HTTP 100 KB, WebSocket 16 KB, webhook 256 KB)       |                   ✅                   |
| NFR-SEC-07 | Abuse control               | nginx rate-limit zones, per-route throttling, Redis-based WebSocket limits (fail-open), invitation/reset cool-downs                          |                   ✅                   |
| NFR-SEC-08 | Media access control        | 10-min LiveKit tokens, no admin grants, moderation only through the API, webhook enforcement, room auto-creation disabled (self-hosted)      |                   ✅                   |
| NFR-SEC-09 | Webhook authenticity        | Signature check on raw body; route also blocked at the public proxy                                                                          |                   ✅                   |
| NFR-SEC-10 | Secrets and least privilege | Env-only secrets validated at start; DB user limited to one database; write-only keys for Egress; non-root container; internal-only DB/Redis |                   ✅                   |
| NFR-SEC-11 | Transport and headers       | TLS 1.2+, HSTS, helmet, CORS allow-list, `no-store` on API responses                                                                         |                   ✅                   |
| NFR-SEC-12 | Output safety               | Chat as plain text, escaped email HTML, subject header-injection stripping, CSV formula neutralisation                                       | ✅ (client must render text, not HTML) |
| NFR-SEC-13 | Error hygiene               | Generic 500s, no stack traces, Mongo errors without values                                                                                   |                   ✅                   |
| NFR-SEC-14 | Auditability                | Immutable activity log (not transactional with the action)                                                                                   |                   🟡                   |
| NFR-SEC-15 | Brute-force defence         | Per-IP limits only; no per-account lockout (avoids lock-out abuse)                                                                           |                   🟡                   |
| NFR-SEC-16 | MFA, refresh-token rotation | —                                                                                                                                            |                   🔲                   |

### 7.2 Privacy and compliance

| ID         | Requirement                  | Mechanism                                                                                                   | Status |
| ---------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------- | :----: |
| NFR-PRV-01 | Data minimisation            | Reports and exports contain no emails; display names resolved at read time (deleted users → "Deleted User") |   ✅   |
| NFR-PRV-02 | Confidential direct messages | Visible only to sender and recipient — not hosts, not admins                                                |   ✅   |
| NFR-PRV-03 | Erasure                      | Account deletion pipeline (§6.15)                                                                           |   ✅   |
| NFR-PRV-04 | Retention limits             | TTL indexes and cleanup jobs (§16)                                                                          |   ✅   |
| NFR-PRV-05 | Recording transparency       | Real-time and join-time recording state; consent policy is the deployer's duty                              |   🟡   |
| NFR-PRV-06 | No admin content access      | Admin sees metadata and counts only                                                                         |   ✅   |
| NFR-PRV-07 | Data export for subjects     | —                                                                                                           |   🔲   |

### 7.3 Performance (targets, not yet load-tested)

| ID          | Requirement                                           | Target                                                                | Status |
| ----------- | ----------------------------------------------------- | --------------------------------------------------------------------- | :----: |
| NFR-PERF-01 | Typical REST requests (excluding media/storage calls) | p95 ≤ 300 ms at nominal load                                          |   🎯   |
| NFR-PERF-02 | Chat fan-out within one region                        | p95 ≤ 500 ms                                                          |   🎯   |
| NFR-PERF-03 | Admission → waiting user notified                     | ≤ 1 s over WebSocket, ≤ 5 s by polling                                |   🎯   |
| NFR-PERF-04 | Join → token issued                                   | ≤ 1 s (excluding client connection time)                              |   🎯   |
| NFR-PERF-05 | Report endpoints at maximum ranges                    | ≤ 5 s                                                                 |   🎯   |
| NFR-PERF-06 | Bounded work                                          | All lists paginated; aggregation windows capped; job batches ≤ 50–500 |   ✅   |

### 7.4 Scalability

| ID         | Requirement              | Mechanism                                                                                        | Status |
| ---------- | ------------------------ | ------------------------------------------------------------------------------------------------ | :----: |
| NFR-SCL-01 | Horizontal API scaling   | Stateless instances; WebSocket-only transport + Redis adapter (no sticky sessions)               |   ✅   |
| NFR-SCL-02 | Safe multi-instance jobs | BullMQ job schedulers with fixed ids; every job idempotent                                       |   ✅   |
| NFR-SCL-03 | Meeting size             | ≤ 100 participants (configurable), enforced by LiveKit                                           |   ✅   |
| NFR-SCL-04 | Media scaling            | Single LiveKit node with one UDP port; larger scale needs host networking / port range / cluster |   🟡   |
| NFR-SCL-05 | Storage growth           | TTL indexes and retention policies                                                               |   ✅   |
| NFR-SCL-06 | Recording capacity       | Planning figure ≈ 4 vCPU per concurrent recording                                                |   🎯   |

### 7.5 Reliability and availability

| ID         | Requirement          | Mechanism                                                                    | Status |
| ---------- | -------------------- | ---------------------------------------------------------------------------- | :----: |
| NFR-REL-01 | Idempotent commands  | start, end, cancel, admit, deny, remove, delete, leave                       |   ✅   |
| NFR-REL-02 | Concurrency safety   | Unique indexes (partial where needed) + conditional atomic updates           |   ✅   |
| NFR-REL-03 | Self-healing         | Safety-net jobs (§15.2)                                                      |   ✅   |
| NFR-REL-04 | Graceful degradation | Optional services (LiveKit, Egress, SMTP, S3) do not take the API down       |   ✅   |
| NFR-REL-05 | Graceful shutdown    | Readiness flips first; 30 s drain; hooks close workers, sockets, connections |   ✅   |
| NFR-REL-06 | Availability         | 99.5 % monthly for the single-host deployment                                |   🎯   |
| NFR-REL-07 | Backup / recovery    | Daily `mongodump`, 14-day retention; RPO ≤ 24 h, RTO ≤ 2 h (manual restore)  |   🟡   |
| NFR-REL-08 | Durability           | MongoDB journaling, Redis AOF (`everysec`)                                   |   ✅   |
| NFR-REL-09 | High availability    | Multi-node MongoDB, multi-host deployment                                    |   🔲   |

### 7.6 Data integrity

| ID         | Requirement             | Mechanism                                                                                                                                                       | Status |
| ---------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----: |
| NFR-DAT-01 | Uniqueness              | email; meeting code; participant (meeting, user); invitation (meeting, email); one active recording per meeting; one occurrence per series date; chat client id |   ✅   |
| NFR-DAT-02 | Cross-store consistency | Database first, then external system, with retries and reconcilers (no distributed transaction)                                                                 |   ✅   |
| NFR-DAT-03 | State-machine integrity | Every transition is a guarded update on the expected current state                                                                                              |   ✅   |

### 7.7 Observability

| ID         | Requirement                                            | Mechanism                                                                     | Status |
| ---------- | ------------------------------------------------------ | ----------------------------------------------------------------------------- | :----: |
| NFR-OBS-01 | Request correlation                                    | `X-Request-Id` accepted or generated, echoed in response, error body and logs |   ✅   |
| NFR-OBS-02 | Error logging                                          | 5xx logged with stack and request id; 4xx not logged                          |   ✅   |
| NFR-OBS-03 | Health and queue visibility                            | `/health/*`, BullMQ counters in admin details                                 |   ✅   |
| NFR-OBS-04 | Structured logs and metrics (Prometheus/OpenTelemetry) | —                                                                             |   🔲   |

### 7.8 Maintainability

| ID         | Requirement          | Mechanism                                                                                                   | Status |
| ---------- | -------------------- | ----------------------------------------------------------------------------------------------------------- | :----: |
| NFR-MNT-01 | Modularity           | Modular monolith; controller → facade → services → repository; modules decoupled by an in-process event bus |   ✅   |
| NFR-MNT-02 | Read-only modules    | `meeting-history`, `reports`, `admin` (reads) never write other modules' data                               |   ✅   |
| NFR-MNT-03 | Configuration safety | Fail-fast environment validation                                                                            |   ✅   |
| NFR-MNT-04 | Automated tests      | Unit tests for error mapping, env validation, health logic; broader suites planned (§18)                    |   🟡   |
| NFR-MNT-05 | API documentation    | `.http` files per module; OpenAPI planned                                                                   |   🟡   |

### 7.9 Interoperability and compatibility

| ID         | Requirement                                                                                                        | Status |
| ---------- | ------------------------------------------------------------------------------------------------------------------ | :----: |
| NFR-INT-01 | S3 API compatible storage (AWS S3, Cloudflare R2, MinIO)                                                           |   ✅   |
| NFR-INT-02 | LiveKit Cloud or self-hosted LiveKit                                                                               |   ✅   |
| NFR-INT-03 | Socket.IO v4 clients over WebSocket                                                                                |   ✅   |
| NFR-INT-04 | Timestamps ISO-8601 UTC; IANA time zones; UTF-8 everywhere (Arabic names, CSV with BOM, ASCII-safe download names) |   ✅   |
| NFR-INT-05 | Calendar clients via RFC 5545 `.ics`                                                                               |   ✅   |

### 7.10 Operability and deployability

| ID         | Requirement                 | Mechanism                                                   | Status |
| ---------- | --------------------------- | ----------------------------------------------------------- | :----: |
| NFR-OPS-01 | Containerised deployment    | Docker Compose: nginx, API, MongoDB, Redis, LiveKit, Egress |   ✅   |
| NFR-OPS-02 | Ordered, health-gated start | `depends_on` with health conditions; replica-set init job   |   ✅   |
| NFR-OPS-03 | Reproducibility             | Pinned LiveKit/Egress versions (compose refuses `latest`)   |   ✅   |
| NFR-OPS-04 | Developer experience        | Dev compose with Mongo RS, Redis, LiveKit, MinIO            |   ✅   |

---

## 8. Business rules and limits

| Area          | Rule                                        | Value                                            |
| ------------- | ------------------------------------------- | ------------------------------------------------ |
| Meeting       | Max participants (configurable)             | 2–100, default 50                                |
| Meeting       | Duration / schedule horizon                 | ≤ 24 h; start ≤ 1 year ahead                     |
| Meeting       | Active meetings per host                    | 50                                               |
| Meeting       | Live-meeting safety net                     | ended after 12 h                                 |
| Meeting       | Empty room timeout                          | 5 min                                            |
| Participants  | Waiting room size                           | 200                                              |
| Participants  | Co-hosts                                    | 10                                               |
| Participants  | Sockets per user per meeting                | 5                                                |
| Auth          | Password length                             | 8–72                                             |
| Auth          | Reset token / re-request cool-down          | 15 min / 60 s                                    |
| Auth          | Access token lifetime                       | 1 h (`JWT_EXPIRES_IN_SECONDS`)                   |
| Media         | LiveKit token lifetime                      | 10 min (60 s – 1 h)                              |
| Invitations   | Emails per request / per meeting            | 50 / 100                                         |
| Invitations   | Resends / cool-down                         | 5 / 5 min                                        |
| Invitations   | Message length                              | 500                                              |
| Series        | Active per host / invitees / count / span   | 10 / 100 / 200 / 3 years                         |
| Series        | Generation horizon                          | 30 days                                          |
| Chat          | Message length / rate                       | 2000 chars / 10 per 10 s                         |
| Reactions     | Rate / raised hands                         | 5 per 5 s / 100                                  |
| Recording     | Stored per host / retention / link lifetime | 100 / 30 days / 10 min                           |
| Scheduling    | Reminder lead / reschedule debounce         | 15 min / 1 min                                   |
| Scheduling    | `MISSED` grace                              | 24 h after end; 7 days if unscheduled            |
| Reports       | Maximum range (day / week / month)          | host 366 d / 3 y / 5 y; admin 92 d / 366 d / 3 y |
| Activity logs | Retention                                   | 365 days (30 – 3650)                             |

---

## 9. Use cases

### 9.1 Catalogue

| ID    | Use case                                              | Primary actor            |
| ----- | ----------------------------------------------------- | ------------------------ |
| UC-01 | Register and log in                                   | Visitor                  |
| UC-02 | Reset forgotten password                              | Visitor                  |
| UC-03 | Manage profile, password, email verification          | User                     |
| UC-04 | Create / edit / cancel a meeting                      | Host                     |
| UC-05 | Create a recurring series                             | Host                     |
| UC-06 | Invite people to a meeting or series                  | Host                     |
| UC-07 | Start a meeting                                       | Host                     |
| UC-08 | Join a meeting (direct, invited, or via waiting room) | User                     |
| UC-09 | Admit / deny waiting users                            | Host, Co-host            |
| UC-10 | Remove a participant / change a role                  | Host, Co-host            |
| UC-11 | Chat (public and private), react, raise hand          | Participant              |
| UC-12 | Start / stop recording                                | Host, Co-host            |
| UC-13 | End a meeting                                         | Host / System / Admin    |
| UC-14 | Share, download or delete a recording                 | Host                     |
| UC-15 | Watch a shared recording                              | Participant              |
| UC-16 | Review history and attendance, export CSV             | Host, Participant        |
| UC-17 | View analytics                                        | Host, Participant, Admin |
| UC-18 | Review activity log                                   | Host, Admin              |
| UC-19 | Suspend / delete a user, revoke sessions              | Admin                    |
| UC-20 | Force-end / cancel a meeting, delete a recording      | Admin                    |
| UC-21 | Retry a stuck account cleanup                         | Admin                    |
| UC-22 | Delete my account                                     | User                     |
| UC-23 | Receive reminders and change notices                  | Invitee                  |
| UC-24 | Reconcile missed events (jobs)                        | System                   |

### 9.2 UC-08 — Join a meeting

|                    |                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Actor**          | Authenticated user                                                                                                                                                                                                                                                                                                                                                                            |
| **Preconditions**  | Meeting exists and is `LIVE`; user is `ACTIVE`                                                                                                                                                                                                                                                                                                                                                |
| **Main flow**      | 1. User submits the code. 2. System checks meeting state and any existing participation. 3. If host / waiting room off / invited / previously admitted → `ADMITTED` and a media token is returned. 4. Otherwise → `WAITING`; moderators are notified. 5. After admission the user requests a token and connects to LiveKit. 6. LiveKit webhook confirms the connection; presence is recorded. |
| **Alternatives**   | Meeting not started → 409. Meeting closed → 410. User blocked → 403. Waiting room full → 409. Concurrent duplicate request → same participant row is reused.                                                                                                                                                                                                                                  |
| **Postconditions** | Participant record reflects the outcome; chat/hand/waiting channels are available after `meeting:join`.                                                                                                                                                                                                                                                                                       |

### 9.3 UC-12 — Record a meeting

|                   |                                                                                                                                                                                                                                                                                                                               |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Actor**         | Host or co-host                                                                                                                                                                                                                                                                                                               |
| **Preconditions** | Meeting `LIVE`; `recordingAllowed`; storage and LiveKit configured; host under the 100-recording cap                                                                                                                                                                                                                          |
| **Main flow**     | 1. Moderator starts recording. 2. System inserts a `STARTING` record (unique active) and notifies the room. 3. System asks LiveKit Egress to record into S3. 4. Webhook `egress_started` → `ACTIVE`. 5. Moderator stops (or the meeting ends). 6. Webhook `egress_ended` → `COMPLETED` with size and expiry; host is emailed. |
| **Alternatives**  | Egress/S3 failure → `FAILED` (reason logged, never exposed). Webhook lost → reconcile job inspects LiveKit and the bucket.                                                                                                                                                                                                    |

### 9.4 UC-22 — Delete my account

|                   |                                                                                                                                                                                                                                                                               |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Actor**         | User                                                                                                                                                                                                                                                                          |
| **Preconditions** | Correct password; no live hosted meeting                                                                                                                                                                                                                                      |
| **Main flow**     | 1. Create a cleanup record. 2. Cancel hosted series and meetings; flush notifications. 3. Remove the user's invitations. 4. Anonymise the account; revoke sessions. 5. Queue background cleanup: leave open meetings, erase chat, delete recording files, clear descriptions. |
| **Alternatives**  | Any background step fails → retried with backoff; a sweeper re-queues; after 30 failures an admin sees it and can retry.                                                                                                                                                      |

---

## 10. Domain model

### 10.1 Entity relationships

```mermaid
erDiagram
  USER ||--o{ MEETING : hosts
  USER ||--o{ PARTICIPANT : "joins as"
  MEETING ||--o{ PARTICIPANT : has
  MEETING ||--o{ INVITATION : has
  MEETING ||--o{ CHAT_MESSAGE : contains
  MEETING ||--o{ RECORDING : produces
  MEETING ||--o| REACTION_SUMMARY : "summarised by"
  MEETING_SERIES ||--o{ MEETING : "generates occurrences"
  USER ||--o{ MEETING_SERIES : owns
  USER ||--o{ ACTIVITY_LOG : "acts in"
  USER ||--o| ACCOUNT_DELETION : "cleanup tracked by"

  USER {
    string id PK
    string email UK
    string role
    string status
    string timezone
  }
  MEETING {
    string id PK
    string code UK
    string hostId FK
    string status
    string seriesId FK
  }
  PARTICIPANT {
    string id PK
    string meetingId FK
    string userId FK
    string role
    string status
  }
  RECORDING {
    string id PK
    string meetingId FK
    string status
    boolean active
  }
```

### 10.2 Data dictionary

| Collection           | Purpose                                | Key fields                                                                                                                                                                            | Constraints / indexes                                                            | Retention                         |
| -------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------- |
| `users`              | Accounts                               | name, email, `passwordHash` (hidden), role, status, timezone, verification and reset token hashes + expiry, `lastLoginAt`, `deletedAt`                                                | unique email                                                                     | until deletion (then anonymised)  |
| `meetings`           | Meetings and occurrences               | `_id` (= LiveKit room name), hostId, title, description, code, status, schedule, lifecycle timestamps, `settings`, `scheduleVersion`, `seriesId`, `occurrenceDate`, `seriesException` | unique code; unique (seriesId, occurrenceDate) partial; host/status/date indexes | kept                              |
| `participants`       | Membership, moderation state, presence | meetingId, userId, role, status, `admittedAt`, `lastSeenAt`, `leftAt`, block info, `firstJoinedAt`, `connectedSince`, `presenceAt`, `totalSeconds`                                    | unique (meetingId, userId)                                                       | kept                              |
| `invitations`        | Per-meeting invitations                | meetingId, email, userId?, status, send/reminder/notification markers                                                                                                                 | unique (meetingId, email)                                                        | TTL: 90 days after meeting closes |
| `meeting_series`     | Recurrence definitions                 | host, title, timezone, startDate/Time, duration, recurrence rule, invitees, status, `version`, `generatedThrough`                                                                     | by host/status                                                                   | kept                              |
| `chat_messages`      | Chat                                   | meetingId, senderId, recipientId?, content, clientMessageId, deletion marks                                                                                                           | unique (meeting, sender, clientMessageId) partial                                | TTL 90 days                       |
| `reaction_summaries` | Post-meeting counters                  | `_id` = meetingId, reactions, totals                                                                                                                                                  | —                                                                                | kept                              |
| `recordings`         | Recording lifecycle                    | meetingId, hostId, status, `active`, egress id, file key, size, duration, `shared`, `expiresAt`                                                                                       | unique active recording per meeting (partial)                                    | file deleted after 30 days        |
| `activity_logs`      | Audit trail                            | action, actorId, targetUserId, meetingId, entityId, sanitised metadata                                                                                                                | immutable fields                                                                 | TTL 365 days                      |
| `account_deletions`  | Cleanup tracker                        | `_id` = userId, completed steps, attempts, last error                                                                                                                                 | TTL after completion                                                             | 90 days after completion          |

**Redis (ephemeral)**: token blacklist, per-user session cutoff, rate-limit counters, raised-hands sorted sets, reaction counters, admin report cache, BullMQ queues, Socket.IO pub/sub, LiveKit/Egress coordination.

### 10.3 State machines

**Meeting**

```mermaid
stateDiagram-v2
  [*] --> SCHEDULED
  SCHEDULED --> LIVE: host starts
  SCHEDULED --> CANCELLED: host or admin cancels
  SCHEDULED --> MISSED: housekeeping
  LIVE --> ENDED: host end, room finished, sweeper, admin
  ENDED --> [*]
  CANCELLED --> [*]
  MISSED --> [*]
```

**Participant**

```mermaid
stateDiagram-v2
  [*] --> WAITING: join with waiting room
  [*] --> ADMITTED: host, invited or open room
  WAITING --> ADMITTED: admit
  WAITING --> DENIED: deny
  WAITING --> LEFT: leave
  WAITING --> REMOVED: remove
  ADMITTED --> LEFT: leave
  ADMITTED --> REMOVED: remove
  LEFT --> ADMITTED: rejoin after earlier admission
  LEFT --> WAITING: new request
  DENIED --> ADMITTED: moderator admits again
  REMOVED --> ADMITTED: moderator admits again
```

**Recording**

```mermaid
stateDiagram-v2
  [*] --> STARTING
  STARTING --> ACTIVE: egress started
  STARTING --> STOPPING: stop requested
  STARTING --> FAILED: start error or timeout
  ACTIVE --> STOPPING: stop requested
  ACTIVE --> COMPLETED: meeting ended or limit reached
  ACTIVE --> FAILED: egress failed
  ACTIVE --> ABORTED: egress aborted
  STOPPING --> COMPLETED: egress ended with file
  STOPPING --> FAILED: no file
  COMPLETED --> DELETED: delete or retention
  FAILED --> DELETED: delete
  ABORTED --> DELETED: delete
```

Series: `ACTIVE → CANCELLED | COMPLETED`. Invitation: `PENDING → ACCEPTED | REVOKED` (revoked can be reactivated).

---

## 11. Architecture

### 11.1 System context

```mermaid
flowchart LR
  subgraph Clients
    C[Web or mobile client<br/>livekit-client and socket.io]
  end
  subgraph Edge
    N[Nginx<br/>TLS and rate limits]
  end
  subgraph Backend[Docker Compose host]
    A[NestJS API<br/>REST, Socket.IO, webhooks]
    M[(MongoDB<br/>replica set)]
    R[(Redis)]
    L[LiveKit server<br/>SFU]
    E[LiveKit Egress<br/>recorder]
  end
  S3[(S3-compatible storage)]
  SMTP[SMTP provider]

  C -- HTTPS and WSS --> N
  N --> A
  N -- WSS signalling --> L
  C -- UDP 7882 or TCP 7881 media --> L
  A --> M
  A --> R
  A -- room and egress API --> L
  L -- signed webhooks --> A
  L --- R
  E --- R
  E -- joins room --> L
  E -- uploads MP4 --> S3
  A -- presign, head, delete --> S3
  A -- emails via queue --> SMTP
  C -- signed download URL --> S3
```

### 11.2 Architectural style

- **Modular monolith** (NestJS). Each feature is a module: `module → controller/gateway → facade → services → repository → schema`.
- **Control plane vs media plane.** The API owns identity, authorization, lifecycle and data; LiveKit carries audio/video. The API mints short-lived tokens only after authorization and reacts to LiveKit through signed webhooks.
- **Event-driven decoupling** inside one process (`DomainEvents`): moderation, lifecycle and settings changes emit events that the real-time layer, recordings and reactions consume — no circular module dependencies. Cross-instance fan-out is handled by the Socket.IO Redis adapter.
- **Safety nets over distributed transactions.** State is written first; external effects follow; reconcilers repair gaps.

### 11.3 Module map

| Module            | Responsibility                                                | Depends on                                                        |
| ----------------- | ------------------------------------------------------------- | ----------------------------------------------------------------- |
| `auth`            | Registration, login, logout, reset, JWT, revocation           | users model, Redis, queue                                         |
| `users`           | Profile, password, verification, deletion, admin user ops     | auth, account-cleanup                                             |
| `meetings`        | Meeting CRUD, lifecycle, LiveKit rooms, sweeper               | auth, LiveKit                                                     |
| `participants`    | Join, tokens, waiting-room state, moderation, presence writes | meetings, invitations, LiveKit                                    |
| `waiting-room`    | Real-time waiting room over Socket.IO                         | participants, realtime                                            |
| `realtime`        | Socket.IO auth, sessions, membership checks, rate limits      | auth, meetings, participants                                      |
| `chat`            | Persistent chat, history, deletion                            | participants, realtime                                            |
| `reactions`       | Reactions, hands, summaries                                   | realtime, meetings                                                |
| `invitations`     | Invitations and email                                         | meetings                                                          |
| `scheduling`      | Reminders, notices, calendar, `MISSED`, recurring series      | meetings, invitations                                             |
| `recordings`      | Egress control, storage, access, retention                    | participants, LiveKit, storage                                    |
| `webhooks`        | LiveKit webhook handling and reconciliation                   | meetings, participants, recordings                                |
| `meeting-history` | Read-only history and attendance                              | schemas only                                                      |
| `reports`         | Read-only analytics                                           | schemas only                                                      |
| `activity-logs`   | Audit trail (global recorder)                                 | —                                                                 |
| `account-cleanup` | Resumable erasure pipeline                                    | meetings, scheduling, invitations, participants, chat, recordings |
| `admin`           | Admin operations over other modules' services                 | users, meetings, recordings, account-cleanup                      |
| `health`          | Liveness, readiness, details                                  | Mongo, Redis, LiveKit                                             |

Infrastructure: `events` (bus), `livekit`, `realtime` (Redis adapter and state), `storage` (S3), `redis`, `queues` and `mail` (shared with the email pipeline).

### 11.4 Technology stack

| Layer                  | Choice                                           |
| ---------------------- | ------------------------------------------------ |
| Language / framework   | TypeScript, NestJS, Node.js 22                   |
| Persistence            | MongoDB 7 (Mongoose), replica set                |
| Cache / queues / state | Redis 7 (ioredis, BullMQ, cache manager)         |
| Real-time              | Socket.IO 4 (WebSocket transport, Redis adapter) |
| Media                  | LiveKit server (SFU) and LiveKit Egress          |
| Storage                | S3-compatible via AWS SDK v3, presigned URLs     |
| Validation             | class-validator / class-transformer              |
| Time zones             | luxon                                            |
| Security               | bcrypt, JWT (HS256), helmet, throttler           |
| Edge                   | nginx 1.27, Let's Encrypt (certbot)              |
| Packaging              | Docker (multi-stage, non-root), Docker Compose   |

### 11.5 Background jobs

| Queue                    | Job                 | Interval           | Purpose                                                    |
| ------------------------ | ------------------- | ------------------ | ---------------------------------------------------------- |
| `meeting-lifecycle`      | sweep               | 5 min              | End stale live meetings; delete rooms of closed meetings   |
| `livekit-reconcile`      | reconcile           | 10 min             | Close presence for ended meetings whose webhook was lost   |
| `meeting-scheduling`     | tick                | 1 min              | Reminders, reschedule and cancellation notices             |
| `meeting-scheduling`     | housekeeping        | 10 min             | `MISSED`, invitation retention stamping, series completion |
| `meeting-scheduling`     | series-generate     | 15 min             | Generate occurrences on the rolling horizon                |
| `recordings-maintenance` | reconcile / cleanup | 5 min / 1 h        | Settle lost egress events; delete expired files            |
| `account-cleanup`        | purge / sweep       | on demand / 10 min | Resumable erasure steps                                    |
| send-email               | email delivery      | on demand          | Transactional email                                        |

### 11.6 Deployment topology

```mermaid
flowchart TB
  Internet((Internet)) -->|80, 443| nginx
  Internet -->|7881 tcp, 7882 udp| livekit
  subgraph net[Private Docker network]
    nginx --> app
    nginx --> livekit
    app --> mongo[(mongo)]
    app --> redis[(redis)]
    app --> livekit
    livekit --> redis
    livekit -->|webhooks| app
    egress --> redis
    egress --> livekit
  end
  egress -->|upload| S3[(Object storage)]
```

Only nginx and the two media ports are published. MongoDB, Redis, the API, LiveKit signalling and Egress are reachable only inside the private network. Public paths `/health/*` (except liveness), `/webhooks/livekit` and LiveKit `/twirp/` are blocked at nginx.

---

## 12. Key flows

### 12.1 Join through the waiting room

```mermaid
sequenceDiagram
  actor G as Guest
  actor H as Host
  participant API as NestJS API
  participant DB as MongoDB
  participant WS as Socket.IO
  participant LK as LiveKit

  G->>API: POST /meetings/code/:code/join
  API->>DB: create or load participant
  alt waiting room applies
    API-->>G: status WAITING
    API-->>WS: waiting:requested (moderators)
    WS-->>H: waiting:requested
    H->>WS: waiting:admit
    WS->>API: admit (guarded transition)
    API->>DB: WAITING to ADMITTED
    WS-->>G: waiting:admitted
    G->>API: POST /meetings/:id/token
  else admitted directly
    API-->>G: status ADMITTED
  end
  API->>API: sign LiveKit token (10 min)
  API-->>G: url and token
  G->>LK: connect over WebRTC
  LK->>API: webhook participant_joined
  API->>DB: verify ADMITTED, record presence
```

### 12.2 Recording

```mermaid
sequenceDiagram
  actor H as Host or co-host
  participant API as NestJS API
  participant DB as MongoDB
  participant LK as LiveKit
  participant EG as Egress
  participant S3 as Object storage

  H->>API: POST /meetings/:id/recording/start
  API->>DB: insert STARTING (one active per meeting)
  API-->>H: recording:state event to the room
  API->>LK: start room composite egress (S3 output)
  LK->>EG: dispatch through Redis
  EG->>S3: upload MP4
  LK->>API: webhook egress_started
  API->>DB: STARTING to ACTIVE
  H->>API: POST /meetings/:id/recording/stop
  LK->>API: webhook egress_ended
  API->>DB: COMPLETED with size, duration, expiry
  API-->>H: email recording ready
```

### 12.3 Settling lost events

Webhooks may be dropped by LiveKit under backlog. Every webhook-driven state has a reconciler: unfinished presence of ended meetings, recordings stuck in a non-final state (checked against LiveKit and the bucket), and stale live meetings.

---

## 13. Interfaces

### 13.1 REST API

All REST routes are served under the `/api` prefix; the probes and the LiveKit webhook are excluded from it. Errors share one contract:

```json
{
  "statusCode": 400,
  "code": "VALIDATION_FAILED",
  "message": "Validation failed",
  "details": [{ "field": "settings.maxParticipants", "messages": ["…"] }],
  "requestId": "3f0c…",
  "path": "/api/meetings",
  "timestamp": "2026-12-14T10:00:00.000Z"
}
```

Lists return `{ items, meta }` (page-based) or `{ items, nextCursor }` (chat, activity logs).

| Area         | Endpoints                                                                                                                                                                                                                                                                                                                                |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth         | `POST /auth/register` · `login` · `logout` · `logout-all` · `forgot-password` · `reset-password`                                                                                                                                                                                                                                         |
| Users        | `GET/PATCH /users/me` · `PUT /users/me/password` · `POST /users/me/email-verification` · `POST /users/verify-email` · `DELETE /users/me`                                                                                                                                                                                                 |
| Meetings     | `POST/GET /meetings` · `GET /meetings/code/:code` · `GET/PATCH /meetings/:id` · `POST /meetings/:id/start\|end\|cancel` · `GET /meetings/:id/calendar`                                                                                                                                                                                   |
| Participants | `POST /meetings/code/:code/join` · `POST /meetings/:id/token` · `GET /meetings/:id/participants/me` · `POST /meetings/:id/leave` · `GET /meetings/:id/moderators` · `GET /meetings/:id/participants` · `POST …/participants/admit-all` · `POST …/participants/:pid/admit\|deny\|remove` · `PATCH …/participants/:pid/role`               |
| Invitations  | `POST/GET /meetings/:id/invitations` · `DELETE …/:invId` · `POST …/:invId/resend` · `GET /invitations/mine`                                                                                                                                                                                                                              |
| Series       | `POST/GET /series` · `GET/PATCH /series/:id` · `POST /series/:id/cancel` · `GET /series/:id/occurrences` · `POST /series/:id/invitations` · `DELETE /series/:id/invitations/:email`                                                                                                                                                      |
| Chat         | `GET /meetings/:id/chat/messages` · `DELETE /meetings/:id/chat/messages/:mid`                                                                                                                                                                                                                                                            |
| Reactions    | `GET /meetings/:id/reactions/summary`                                                                                                                                                                                                                                                                                                    |
| Recordings   | `POST /meetings/:id/recording/start\|stop` · `GET /meetings/:id/recording` · `GET /meetings/:id/recordings` · `GET /recordings` · `GET /recordings/:id` · `GET /recordings/:id/download` · `PATCH/DELETE /recordings/:id`                                                                                                                |
| History      | `GET /history/hosted` · `/history/attended` · `/history/meetings/:id` · `…/attendance` · `…/attendance/export`                                                                                                                                                                                                                           |
| Reports      | `GET /reports/host/overview` · `/reports/attendee/overview` · `/reports/admin/overview`                                                                                                                                                                                                                                                  |
| Activity     | `GET /meetings/:id/activity` · `GET /admin/activity-logs`                                                                                                                                                                                                                                                                                |
| Admin        | `GET /admin/users` · `GET /admin/users/:id` · `PATCH …/status` · `GET …/overview` · `POST …/revoke-sessions` · `DELETE /admin/users/:id` · `GET /admin/meetings` · `GET /admin/meetings/:id` · `POST …/end\|cancel` · `GET /admin/recordings` · `DELETE /admin/recordings/:id` · `GET /admin/account-deletions` · `POST …/:userId/retry` |
| Health       | `GET /health` · `/health/ready` · `/health/details`                                                                                                                                                                                                                                                                                      |
| Webhook      | `POST /webhooks/livekit` (signature required, internal network)                                                                                                                                                                                                                                                                          |

### 13.2 WebSocket (Socket.IO namespace `/meetings`, WebSocket transport only)

Authentication: access token in the handshake `auth.token`. Every client event is acknowledged with `{ ok: true, data }` or `{ ok: false, error: { code, message } }`.

| Client → server                                                         | Purpose                                    |
| ----------------------------------------------------------------------- | ------------------------------------------ |
| `meeting:join` / `meeting:leave`                                        | Enter or leave a meeting's real-time rooms |
| `chat:send`                                                             | Public or private message                  |
| `reaction:send`                                                         | Ephemeral reaction                         |
| `hand:raise` · `hand:lower` · `hand:lower-other` · `hand:list`          | Raised-hand queue                          |
| `waiting:join` · `waiting:leave`                                        | Waiting user's channel                     |
| `waiting:list` · `waiting:admit` · `waiting:deny` · `waiting:admit-all` | Moderator waiting-room actions             |

| Server → client                                                                                    | Meaning                     |
| -------------------------------------------------------------------------------------------------- | --------------------------- |
| `chat:message` · `chat:deleted`                                                                    | New or removed message      |
| `reaction:received` · `hand:raised` · `hand:lowered`                                               | Engagement events           |
| `meeting:settings` · `meeting:role` · `meeting:ended`                                              | Meeting-level changes       |
| `recording:state`                                                                                  | Recording started / stopped |
| `waiting:requested` · `waiting:removed` · `waiting:admitted` · `waiting:denied` · `waiting:status` | Waiting-room updates        |

### 13.3 Integrations

| System                       | Direction             | Contract                                                                                                                                                                |
| ---------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LiveKit RoomService / Egress | API → LiveKit         | Create/delete rooms, remove participants, start/stop/list egress                                                                                                        |
| LiveKit webhooks             | LiveKit → API         | Signed; events handled: `participant_joined`, `participant_left`, `participant_connection_aborted`, `room_finished`, `egress_started`, `egress_updated`, `egress_ended` |
| Object storage               | API ↔ S3; Egress → S3 | Head/delete/presign from the API; Egress uploads with write-only keys                                                                                                   |
| SMTP                         | API → provider        | Via the email queue                                                                                                                                                     |

---

## 14. Security analysis

| Threat                                                  | Mitigation                                                                                                                 |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Credential stuffing / brute force                       | nginx and route rate limits, bcrypt cost 12, uniform responses                                                             |
| Account enumeration                                     | Dummy hash compare; uniform forgot-password and invitation results                                                         |
| Token theft / replay                                    | 1 h access tokens, revocation list and per-user cutoff, HTTPS + HSTS                                                       |
| Privilege escalation via mass assignment                | Whitelist validation; `role` can never be supplied; admins only via seed                                                   |
| IDOR (accessing others' meetings, recordings, messages) | Ownership inside queries; 404 for foreign resources                                                                        |
| Removed user re-entering a meeting                      | Status checked before any token; short token lifetime; webhook disconnects non-admitted users; room auto-creation disabled |
| Co-host abusing media API                               | No admin grants ever issued; all moderation goes through the API with hierarchy rules                                      |
| Forged webhooks                                         | Signature on raw body; internal route; blocked at the public proxy                                                         |
| NoSQL / regex injection                                 | Typed DTOs; regex escaping for search                                                                                      |
| XSS via chat or names                                   | Plain-text content; HTML escaped in emails; clients must not use `innerHTML`                                               |
| CSV formula injection                                   | Leading `= + - @` neutralised in exports                                                                                   |
| Email abuse through invitations                         | Verified-host requirement, per-request and per-meeting caps, resend limits, throttles                                      |
| Timing leaks                                            | Constant work in login path; reset-token existence checked before hashing                                                  |
| Resource exhaustion                                     | Payload caps, pagination, aggregation caps, per-user socket cap, queue batch sizes                                         |
| Secret leakage                                          | Env-only, validated; no secrets in images; internal-only datastores; least-privilege DB user and storage keys              |
| Information leakage in errors                           | Generic 5xx, sanitised Mongo errors, `requestId` for correlation                                                           |
| Recording misuse                                        | Opt-in per meeting, room-wide notification, signed short-lived links, admin cannot download                                |

---

## 15. Reliability and failure modes

### 15.1 Design principles

- **Idempotent commands** — retries are safe.
- **Guarded transitions** — `findOneAndUpdate` with the expected state in the filter.
- **Write first, effect second, repair later** — database state precedes LiveKit/S3/email calls; reconcilers fix partial failures.
- **Isolation** — one failing item in a batch never stops the rest; secondary effects (email, audit log, heartbeat) never fail the primary action.

### 15.2 Safety nets

| Gap                                   | Repaired by                                                                  |
| ------------------------------------- | ---------------------------------------------------------------------------- |
| Meeting left `LIVE`                   | Sweeper (12 h) and `room_finished` webhook                                   |
| Room left open for closed meeting     | Sweeper deletes orphan rooms (only UUID-named, known-closed)                 |
| Presence not closed after meeting end | `livekit-reconcile`                                                          |
| Recording stuck / lost webhook        | Recording reconcile (asks LiveKit, then checks the bucket)                   |
| Recording start never reached LiveKit | `START_TIMEOUT` failure after 2 min                                          |
| Notifications interrupted             | Per-recipient claim markers released on failure and retried on the next tick |
| Occurrence generation interrupted     | Unique (series, date) index makes regeneration safe                          |
| Account cleanup interrupted           | Step tracking, retries, sweeper, admin retry                                 |

### 15.3 Failure-mode matrix

| Component down   | Effect                                                                               | Behaviour                                           |
| ---------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------- |
| MongoDB          | Not ready                                                                            | 503 `DATABASE_UNAVAILABLE` within ~5 s              |
| Redis            | Not ready; treated as a hard dependency (revocation checks, queues, real-time state) | Rate limiter fails open; real-time features degrade |
| LiveKit          | Start, end, join-token → 503                                                         | Other APIs work; `degraded` in health details       |
| Egress           | Recording fails                                                                      | Rest unaffected                                     |
| Object storage   | Recording/download/deletion fail                                                     | Deletions retried by jobs                           |
| SMTP             | Emails delayed                                                                       | Queued; core flows unaffected                       |
| One API instance | None if ≥ 2 instances                                                                | Others continue; container restarts                 |
| Lost webhooks    | Temporary inaccuracy                                                                 | Reconcilers settle state                            |

---

## 16. Data lifecycle and retention

| Data                     | Retention                               | Mechanism                                     |
| ------------------------ | --------------------------------------- | --------------------------------------------- |
| Access token             | 1 h (configurable)                      | JWT expiry; revocation entries expire with it |
| Password reset token     | 15 min                                  | Stored hashed with expiry                     |
| LiveKit token            | 10 min (60 s – 1 h)                     | JWT expiry                                    |
| Chat messages            | 90 days                                 | TTL index; sender erasure on account deletion |
| Invitations              | 90 days after meeting closed            | Retention stamp + TTL index                   |
| Activity logs            | 365 days (30 – 3650)                    | TTL index                                     |
| Recordings               | 30 days after completion (configurable) | Cleanup job; host/admin deletion              |
| Download links           | 10 min                                  | Presigned URL expiry                          |
| Account-deletion tracker | 90 days after completion                | TTL index                                     |
| Redis live state         | ≤ 24 h                                  | Key TTLs                                      |
| Backups                  | 14 days                                 | Rotation in the backup script                 |

Account deletion anonymises the user and erases personal content as described in §6.15; audit records keep only identifiers.

---

## 17. Observability and operations

- **Health:** liveness (public), readiness (internal, gates container start order and shutdown), details (admin).
- **Correlation:** `X-Request-Id` end to end (nginx → API → logs → error body).
- **Logs:** 5xx with stack; `json-file` rotation (10 MB × 5) in Docker.
- **Queues:** job counts visible in `/health/details`.
- **Deployment:** `docker compose up -d --build`; seed command for the first admin; rolling restart per service; scale with `--scale app=N`.
- **Certificates:** Let's Encrypt via certbot with pre/post hooks.
- **Backups:** daily `mongodump` script with rotation; restore by `mongorestore`.
- **Configuration:** validated at boot; production requires HTTPS URLs, `wss://` LiveKit URL and strong secrets.

---

## 18. Testing strategy

| Level          | Status     | Scope                                                                                            |
| -------------- | ---------- | ------------------------------------------------------------------------------------------------ |
| Unit           | ✅ started | Error-mapping rules, environment validation, health/readiness logic                              |
| Unit (planned) | 🔲         | Recurrence generation incl. DST, ICS formatting, CSV escaping, cursor encoding, permission rules |
| Concurrency    | 🔲         | Parallel join, admit, start-vs-cancel, duplicate invitation, duplicate recording start           |
| Authorization  | 🔲         | Matrix in §3.3 across all endpoints; IDOR attempts return 404                                    |
| Integration    | 🔲         | API + MongoDB + Redis (test containers); webhook idempotency; account-deletion resumability      |
| End-to-end     | 🔲         | Dev compose with LiveKit and MinIO; join, chat, record, delete                                   |
| Load           | 🔲         | WebSocket fan-out, 100-participant meetings, waiting-room bursts; validate §7.3 targets          |
| Security       | 🔲         | Dependency audit, header checks, rate-limit verification                                         |

Manual verification checklists are maintained per module (happy path, validation, authorization, concurrency, failure injection).

---

## 19. Risks, limitations, future work

### 19.1 Risks

| Risk                                              | Impact                                         | Mitigation / note                                                 |
| ------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------- |
| Single-host deployment                            | Outage on host failure                         | Backups; move to managed MongoDB and multiple hosts               |
| Egress is CPU-heavy                               | Recording contention                           | Dedicated host, capacity planning                                 |
| Lost webhooks                                     | Stale presence/state                           | Reconcilers; short token lifetime                                 |
| Recording consent                                 | Legal exposure                                 | Mandatory client banner; policy owned by deployer                 |
| Redis without password (private network only)     | Lateral movement if a container is compromised | Add `requirepass` across all clients if the threat model requires |
| No refresh tokens                                 | Users re-login hourly                          | Planned                                                           |
| LiveKit API changes (e.g. deprecated egress call) | Breakage on upgrade                            | Isolated in one service; pinned versions                          |
| Audit log not transactional                       | Rare missing entry after a crash               | Outbox pattern if audit becomes legally required                  |

### 19.2 Known limitations

Per-IP (not per-account) brute-force limits · email verification not enforced at login · admins cannot manage roles through the API · reports are live aggregations (not snapshots) · attendance accuracy depends on webhook delivery · chat text of a deleted user's _recipients_ remains until the retention TTL · one nginx location (`/auth/`) must be aligned with the `/api` prefix.

### 19.3 Future work

Refresh tokens and session list · MFA / SSO · TURN for restrictive networks · server-side mute and meeting lock · breakout rooms · transcripts and captions · data export · OpenAPI and client SDK · structured logging, metrics and tracing · HA MongoDB and multi-host media · integration and load test suites.

---

## 20. Glossary

| Term             | Meaning                                                                               |
| ---------------- | ------------------------------------------------------------------------------------- |
| **SFU**          | Selective Forwarding Unit — media server that routes streams without mixing (LiveKit) |
| **Room**         | LiveKit's media session; its name equals the meeting id                               |
| **Egress**       | LiveKit service that records or streams a room                                        |
| **Waiting room** | Holding state until a moderator admits a participant                                  |
| **Moderator**    | Host or co-host                                                                       |
| **Occurrence**   | A single meeting generated from a series                                              |
| **Presence**     | Real connection state derived from LiveKit webhooks                                   |
| **Cutoff**       | Per-user timestamp before which all tokens are invalid                                |
| **Tombstone**    | Minimal record tracking an in-progress or finished erasure                            |
| **Reconciler**   | Background job that repairs state after missed events                                 |
| **Idempotent**   | Repeating the operation has the same effect as doing it once                          |

---

## Appendix A — Configuration

| Group     | Variables                                                                                                                                                                                                                                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core      | `NODE_ENV`, `PORT`, `TRUST_PROXY_HOPS`, `APP_VERSION`, `FRONTEND_URL`, `CORS_ORIGINS`                                                                                                                                                                                                                               |
| Data      | `MONGODB_URI`, `MONGO_AUTO_INDEX`, `MONGO_MAX_POOL_SIZE`, `REDIS_HOST`, `REDIS_PORT`                                                                                                                                                                                                                                |
| Auth      | `JWT_SECRET`, `JWT_EXPIRES_IN_SECONDS`                                                                                                                                                                                                                                                                              |
| LiveKit   | `LIVEKIT_URL`, `LIVEKIT_API_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_TOKEN_TTL_SECONDS`, `EGRESS_HEALTH_URL`                                                                                                                                                                                         |
| Recording | `RECORDING_S3_BUCKET`, `RECORDING_S3_REGION`, `RECORDING_S3_ENDPOINT`, `RECORDING_EGRESS_S3_ENDPOINT`, `RECORDING_S3_FORCE_PATH_STYLE`, `RECORDING_S3_ACCESS_KEY`, `RECORDING_S3_SECRET_KEY`, `RECORDING_EGRESS_ACCESS_KEY`, `RECORDING_EGRESS_SECRET_KEY`, `RECORDING_RETENTION_DAYS`, `RECORDING_URL_TTL_SECONDS` |
| Retention | `ACTIVITY_LOG_RETENTION_DAYS`                                                                                                                                                                                                                                                                                       |
| Seed      | `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ADMIN_FIRST_NAME`, `SEED_ADMIN_LAST_NAME`, `SEED_PROMOTE_EXISTING`                                                                                                                                                                                                 |
| Compose   | `API_DOMAIN`, `LIVEKIT_DOMAIN`, `LIVEKIT_VERSION`, `EGRESS_VERSION`, `MONGO_*`, `REDIS_MAXMEMORY`                                                                                                                                                                                                                   |

## Appendix B — Repository structure

```text
src/
├─ common/            constants, decorators, guards, pipes, filters, middlewares, utils, config
├─ infrastructure/    events, livekit, realtime (Redis adapter/state), storage, redis, queues, mail
├─ modules/
│  ├─ auth/  users/  meetings/  participants/  waiting-room/  realtime/
│  ├─ chat/  reactions/  invitations/  scheduling/ (incl. series/)
│  ├─ recordings/  webhooks/  meeting-history/  reports/
│  ├─ activity-logs/  account-cleanup/  admin/  health/
├─ seed/              first-admin seed script
├─ app.module.ts
└─ main.ts
nginx/  mongo/  livekit/  scripts/  api/   Dockerfile  docker-compose.yml  docker-compose.dev.yml
```
