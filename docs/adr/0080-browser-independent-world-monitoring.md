# ADR-0080: Browser-independent world monitoring

**Status:** Completed — released in Core 0.23.0; isolated full-service verification
**Date:** 2026-12-01
**Related:** ADR-0017, ADR-0021, ADR-0079

---

## Problem and ownership audit

The operator reported that a world launched after Core started in Setup appeared
undetected until a browser opened SheetDelver. Code review confirms browser-driven
monitoring policy, but does not establish that monitoring stopped indefinitely in
that particular run. Setup retries backed off to 60 seconds; idle heartbeat cadence
could reach 120 seconds. Browser engagement could accelerate discovery and governed
immediate reconnect after an unexpected disconnect.

| Component | Existing responsibility | Disposition |
| --- | --- | --- |
| Core composition / SystemService | Creates the normal service-account transport and starts connection before serving client routes | Retain |
| WorldTransportController | Retry timer, status heartbeat, lifecycle transitions and transport commands | Sole normal monitoring owner |
| EngagementService / AppSocketGateway | Browser count, return-to-engagement events and transport policy | Retain presence telemetry only; remove transport policy and subscription |
| CoreSocket | Upstream HTTP/socket operations with connection generation fencing | Retain; Socket.IO automatic reconnect stays disabled |
| WorldBootstrapper | Single in-flight bootstrap/recovery, Store preparation and adapter initialization | Retain; invoked by SystemService's transport connection event |
| Status routes and readiness middleware | Project state or reject requests while not ready | Retain; no lazy bootstrap added |
| Admin recovery actions | Explicit retry, launch/shutdown or approved preparation | Use existing owners, not another background loop |
| Maintenance-only startup | Restricted transport and polling for approved migration recovery | Retain; composition returns before normal SystemService starts |

No additional monitoring service, native browser, SDK connector or duplicate
bootstrap path is introduced. This supersedes ADR-0021's permission for browser
return-to-engagement to wake the service-account monitor.

## Decision

Core monitors Foundry independently of browser presence. Opening, closing or
refreshing a browser cannot connect the service account, reschedule a heartbeat,
or accelerate retry. Clients observe whichever lifecycle state exists and retain
normal readiness/authorization gates.

WorldTransportController owns heartbeat eligibility, a five-second status interval,
nested operation pauses, retry backoff and reconnect. Confirmed Setup uses passive
status polling instead of repeated full connection attempts with growing delay.
An active status starts the existing connection and bootstrap path. Unexpected
transport loss reconnects regardless of browser count. Native launch/reload signals
remain immediate server-side inputs. Redundant connection requests do not cancel
an existing monitor or in-flight connection.

Network/login/discovery failures retain bounded retry backoff, up to 60 seconds.
A five-second status interval is not a five-second readiness guarantee: HTTP
requests, login, native availability and bootstrap take additional time. A known
missing/non-GM service account remains blocked for that world; passive monitoring
can discover Setup or a different world, and explicit Admin recovery remains
available after fixing the account. No authentication or migration gate is bypassed.

There is one scheduled recovery owner: retry scheduling cancels heartbeat, and
heartbeat pause completion cannot compete with a scheduled retry. Disposal cancels
timers, aborts in-flight status observations and detaches transport listeners.
Late observations remain fenced by epoch. Maintenance-only startup keeps its own
restricted monitor exclusively; the normal controller is not composed alongside it.

## Verification and limits

The timer-driven controller/SystemService fixture runs more than thirty minutes
of simulated Setup with zero browsers, verifies five-second passive probes, changes
upstream state to active, and observes the existing bootstrap entry invoked once.
Browser presence changes leave connections and timers unchanged. Unexpected
transport loss reconnects without browsers; redundant connect preserves monitoring;
disposal prevents subsequent reconnect. This test substitutes transport responses
and the bootstrap body, so it verifies orchestration, not native world readiness.
Existing bootstrap integration scenarios cover preparation independently.

Existing controller tests retain nested pause/failure recovery, stale status fencing,
confirmed shutdown, contradictory Setup evidence, closed-account monitoring and
native launch signal behavior. No production or user service/configuration was
changed. Operator acceptance still needs an actual Setup-to-world launch with all
SheetDelver browser tabs closed, then inspection of the already-prepared runtime.

Public API/SDK/configuration contracts and versions are unchanged. Architecture and
configuration guidance describe the new ownership and monitoring cadence. No UI
or screenshot changes are required.

## Addendum — fresh-instance startup, 2026-12-02

The manager still refused to launch Core/Next unless cache/core/worlds.json
already existed. Its suggestion to run setup was incorrect: setup configures
the instance and Admin bootstrap, not world snapshots. This gate prevented the
independent monitor from running on a fresh instance.

Remove the manager gate; retain SetupManager's existing empty-cache behavior and
optional snapshot-import persistence. Live bootstrap seeds WorldStateStore rather
than writing this imported world list. Missing cache is an expected debug message,
not a warning requiring intervention. Service-account, admission, maintenance and
readiness checks remain with their existing owners.

The managed-bootstrap regression reproduces the former failure, then verifies
both dev and start reach Core/Next launch with no worlds cache. Child launches
are intercepted in a copied workspace, so this does not claim a native Foundry
or production-build test. A separate subprocess uses the real SetupManager to
load the empty cache and persist/reload an optional imported world. The existing
timer-driven Setup-to-world test also passes without browser requests. Existing
review data and user services are left intact; native operator acceptance remains
as described above.


## Closeout — 2026-12-02

The full-service acceptance in ADR-0079 now starts real manager/Core/Next processes
with no world cache and a fake upstream in Setup. It observes Setup through process
logs, changes upstream state, then observes world readiness before making any
browser, Admin or status request. This complements the timer-driven thirty-minute
idle test and confirms the complete server-owned startup path. No competing monitor
or client bootstrap owner was added.

Idle Setup heartbeats now retire a transport only if connected; they no longer
repeat disconnect work and informational messages on every healthy probe. The
existing controller suite covers active-world shutdown, retry, stale observations,
account-role blocks and disposal. Unit/client/integration suites and the final
focused controller, typing and lint checks pass.

The implementation is complete. Earlier pending native acceptance is retained as
a rollout limitation, not a claim that this test used a native Foundry installation.
No production configuration, world data, SDK version or authentication policy
changed. See ADR-0079 for the security review and reproducible service scenario.

Published in [Core 0.23.0](https://github.com/sheetdelver/sheetdelver/releases/tag/v0.23.0)
on December 2 after PR #68 passed all five checks and merged. The native-verification
limitation above remains distinct from confirmed publication.
