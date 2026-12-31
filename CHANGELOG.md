# Changelog

All notable user-visible changes to this project will be documented in this file.

## 1.8.6 - 2026-12-31

### Changed

- Applied tested dependency updates from Dependabot PR #154.

## 1.8.5 - 2026-12-31

### Changed

- Applied tested dependency updates from Dependabot PR #152.

## 1.8.4 - 2026-12-28

### Changed

- Applied tested dependency updates from Dependabot PR #150.

## 1.8.3 - 2026-12-25

### Changed

- Applied tested dependency updates from Dependabot PR #148.

## 1.8.2 - 2026-12-24

### Changed

- Applied tested dependency updates from Dependabot PR #146.

## 1.8.1 - 2026-12-23

### Changed

- Applied tested dependency updates from Dependabot PR #144.

## 1.8.0 - 2026-12-22

### Added

- Orgs authorised with DPoP-bound access tokens, including the Apex SOAP requests used by rollback debugging and benchmarks.
- API 68.0 End elements in Flow descriptions, graphs, explanations, searches and element-scoped comparisons. Structural metrics exclude them.
- `sf flow run-mode` lists Flows that run in system context. `sf flow compare` reports run-mode changes.
- `sf flow coverage` shows active Flows and paths that no Apex or Flow test ran, with a `--min-coverage` threshold.
- `sf flow rollback` reactivates the versions that a snapshot recorded as active. `--deactivate-new` also turns off Flows activated since.
- `sf flow impact` lists every Flow affected by a field or Apex class, including parent Flows.
- `sf flow trigger-order` shows the order in which record-triggered Flows run on an object, and where that order is undecided.
- `sf flow snapshot --skip-inactive` captures every active Flow in an org that also has inactive ones.
- `sf flow interviews` shows which Flow versions still have paused or failed interviews.
- `sf flow delete-interviews` deletes them, as a dry run by default. It skips the active version and running interviews unless you name them.
- `sf flow audit --min-api-version` reports Flows on an older API version, and `--issue` limits the audit to chosen findings.
- `--ignore-end-elements` for `sf flow compare` and `sf flow drift` hides changes caused only by re-saving a Flow for API 68.0.

### Changed

- Updated to `@salesforce/core` 9, `@salesforce/sf-plugins-core` 13 and `@oclif/core` 5.
- `sf flow lint` and `sf flow check` require Salesforce Code Analyzer 5.17.0 or later when linting. Earlier versions can skip Flows with End elements and still pass.
- `sf flow prune` and `sf flow delete-version` report interviews that would stop Salesforce deleting a version, and refuse to start while they remain.
- `sf flow activate --flow-version` accepts any version except one saved with errors, including inactive versions that a newer one replaced.

### Fixed

- `sf flow debug`, `sf flow run --rollback` and `sf flow benchmark` failed on every run, because Salesforce's reply and debug log use forms that the plugin did not recognise.
- `sf flow benchmark` no longer requires `--raw-log-dir` when `--exclude-warmup-logs` is not used.

## 1.7.1 - 2026-12-21

### Changed

- Applied tested dependency updates from Dependabot PR #140.

## 1.7.0 - 2026-12-20

### Added

- `sf flow search --exact` matches whole metadata values. Add `--fail-on-match` to report matches and exit with status 1 in CI.

## 1.6.35 - 2026-12-20

### Changed

- Moved Salesforce dev-scripts updates to Dependabot and refreshed GitHub Actions for Node.js 24.
- Updated the build and test tools to Salesforce dev-scripts 15, TypeScript 6 and ESLint 10.

## 1.6.34 - 2026-12-17

### Changed

- Applied tested dependency updates from Dependabot PR #136.

## 1.6.33 - 2026-12-17

### Changed

- Applied tested dependency updates from Dependabot PR #135.

## 1.6.32 - 2026-12-16

### Changed

- Applied tested dependency updates from Dependabot PR #133.

## 1.6.31 - 2026-12-14

### Changed

- Applied tested dependency updates from Dependabot PR #131.

## 1.6.30 - 2026-12-10

### Changed

- Applied tested dependency updates from Dependabot PR #129.

## 1.6.29 - 2026-12-09

### Changed

- Applied tested dependency updates from Dependabot PR #127.

## 1.6.28 - 2026-12-04

### Changed

- Applied tested dependency updates from Dependabot PR #125.

## 1.6.27 - 2026-12-03

### Changed

- Applied tested dependency updates from Dependabot PR #123.

## 1.6.26 - 2026-12-02

### Changed

- Applied tested dependency updates from Dependabot PR #121.

## 1.6.25 - 2026-11-30

### Changed

- Applied tested dependency updates from Dependabot PR #119.

## 1.6.24 - 2026-11-26

### Changed

- Applied tested dependency updates from Dependabot PR #117.

## 1.6.23 - 2026-11-19

### Changed

- Applied tested dependency updates from Dependabot PR #115.

## 1.6.22 - 2026-11-18

### Changed

- Applied tested dependency updates from Dependabot PR #113.

## 1.6.21 - 2026-11-13

### Changed

- Applied tested dependency updates from Dependabot PR #111.

## 1.6.20 - 2026-11-12

### Changed

- Applied tested dependency updates from Dependabot PR #109.

## 1.6.19 - 2026-11-11

### Changed

- Applied tested dependency updates from Dependabot PR #107.

## 1.6.18 - 2026-11-09

### Changed

- Applied tested dependency updates from Dependabot PR #105.

## 1.6.17 - 2026-11-06

### Changed

- Applied tested dependency updates from Dependabot PR #103.

## 1.6.16 - 2026-11-05

### Changed

- Applied tested dependency updates from Dependabot PR #101.

## 1.6.15 - 2026-11-04

### Changed

- Applied tested dependency updates from Dependabot PR #99.

## 1.6.14 - 2026-10-30

### Changed

- Applied tested dependency updates from Dependabot PR #97.

## 1.6.13 - 2026-10-29

### Changed

- Applied tested dependency updates from Dependabot PR #95.

## 1.6.12 - 2026-10-28

### Changed

- Applied tested dependency updates from Dependabot PR #93.

## 1.6.11 - 2026-10-26

### Changed

- Applied tested dependency updates from Dependabot PR #91.

## 1.6.10 - 2026-10-26

### Changed

- Applied tested dependency updates from Dependabot PR #89.

## 1.6.9 - 2026-10-22

### Changed

- Applied tested dependency updates from Dependabot PR #87.

## 1.6.8 - 2026-10-22

### Changed

- Applied tested dependency updates from Dependabot PR #85.

## 1.6.7 - 2026-10-20

### Changed

- Applied dependency updates from Dependabot PRs #74, #76, #77, #80, #81, and #82.
- Fixed declaration builds when dependency updates install multiple Salesforce Kit versions.
- Resume unfinished automated releases and retry interrupted publication before queuing further dependency updates.

## 1.6.6 - 2026-09-23

### Changed

- Applied tested dependency updates from Dependabot PR #72.

## 1.6.5 - 2026-09-21

### Changed

- Applied tested dependency updates from Dependabot PR #70.

## 1.6.4 - 2026-09-17

### Changed

- Applied tested dependency updates from Dependabot PR #68.

## 1.6.3 - 2026-09-16

### Changed

- Applied tested dependency updates from Dependabot PR #66.

## 1.6.2 - 2026-09-14

### Changed

- Applied tested dependency updates from Dependabot PR #64.

## 1.6.1 - 2026-09-07

### Changed

- Applied tested dependency updates from Dependabot PR #62.

## 1.6.0 - 2026-09-05

- Use Salesforce Code Analyzer for both org-backed and local Flow linting.
- Add changed-file CI analysis and qualified, project-wide lint baselines.
- Add benchmark JSONL streaming, graceful interruption and performance regression comparisons.
- Correct urgent dependency-release classification and add installed-package cross-platform smoke tests.
- Add Flow metadata search, resource usage inspection and element explanations.
- Add interface-only comparisons and graph change highlighting.
- Add multi-Flow snapshots, read-only drift checks and recursive local-directory graphs.

## 1.5.11 - 2026-09-03

### Changed

- Applied tested dependency updates from Dependabot PR #56.

## 1.5.10 - 2026-09-02

### Changed

- Applied tested dependency updates from Dependabot PR #54.

## 1.5.9 - 2026-09-01

### Changed

- Applied tested dependency updates from Dependabot PR #52.

## 1.5.8 - 2026-08-28

### Changed

- Applied tested dependency updates from Dependabot PR #50.

## 1.5.7 - 2026-08-24

### Changed

- Applied tested dependency updates from Dependabot PR #48.

## 1.5.6 - 2026-08-22

### Changed

- Applied tested dependency updates from Dependabot PR #44.

## 1.5.5 - 2026-08-16

### Changed

- Applied tested dependency updates from Dependabot PR #41.

## 1.5.4 - 2026-08-16

### Fixed

- Corrected nightly Dependabot release queuing to recognise every GitHub representation of the Dependabot actor and
  added explicit diagnostics for queued and skipped pull requests.

## 1.5.3 - 2026-08-07

### Changed

- Applied tested dependency updates from Dependabot PR #37.

## 1.5.2 - 2026-08-07

### Added

- Added automatic patch releases for narrowly validated npm Dependabot updates after they pass the full quality gate,
  with immediate processing for updates matched to high or critical vulnerability alerts and nightly processing
  otherwise.

### Changed

- Grouped future nightly npm patch and minor updates, and separately grouped npm security updates, into focused
  Dependabot pull requests; automated dependency releases are documented in the changelog.

## 1.5.1 - 2026-08-01

### Changed

- Corrected Salesforce Code Analyzer setup guidance so local Flow lint no longer claims Python 3.10 is required and
  instead defers dependency requirements to the installed Analyzer plugin.

## 1.5.0 - 2026-07-29

### Added

- Added local `.flow-meta.xml` analysis to `sf flow lint`, `sf flow check`, `sf flow describe` and `sf flow graph`
  through `--source-file`, without requiring an authenticated org.
- Added strict local XML validation, Salesforce Code Analyzer Flow Scanner linting with installation consent,
  structural metrics, local graph rendering and complete source-file locations in SARIF reports.
- Added local-to-local and local-to-org comparisons through `sf flow compare --from-file` and `--to-file`.
- Added recursive project-wide Flow linting, checks, metrics and local subflow resolution through `--source-dir`.
- Added `sf flow run --if-active-version` to guard invocation and rollback debugging against an unexpected activation.
- Added `sf flow debug` as the clearer equivalent of `sf flow run --rollback`, using the same rollback execution,
  request-scoped SOAP log, dry-run, output and safety implementation without requiring the rollback flag.
- Added `sf flow benchmark` to run repeatable rollback-isolated warm-up and measured samples against the active version
  of a directly invocable autolaunched Flow.
- Added deterministic varied-input assignment, configurable concurrency, min/max/mean and nearest-rank percentile
  statistics for per-sample wall-clock and Salesforce CPU time, total wall-clock time and measured throughput.
- Added optional raw debug-log retention, production confirmation, active-version concurrency guards, failure policy
  controls and a non-executing dry-run preflight.
- Added a positive whole-minute per-sample SOAP timeout without a plugin-defined maximum. Timed-out transactions have
  unknown rollback status, are never retried and stop new benchmark scheduling. Any other sample whose rollback
  cannot be verified also stops scheduling.

### Safety and compatibility

- Benchmark execution sustains requested concurrency through the shared Apex SOAP transport and verifies completion
  and rollback markers for every completed sample. Raw logs are drained after request timing with bounded writes and
  owner-only permissions on POSIX systems.
- Rollback affects database changes in the current transaction only. It cannot reverse callouts, email, asynchronous
  work or separately committed transactions; production execution therefore requires `--confirm`.
- Benchmark workload, concurrency, input-file-size and input-count are not capped by the plugin. Numeric workload
  flags must still be safe integers with the required positive or non-negative sign. Returned logs are streamed to
  private staging only when requested and published after successful completion.

### Changed

- Rollback Flow execution now uses one Apex SOAP request with a request-scoped `DebuggingHeader`. The raw log is
  returned inline, so the plugin no longer creates `DebugLevel` or `TraceFlag` records, polls `ApexLog`, downloads a
  separate log body or applies the former REST URI-size limit. `--wait` now controls the SOAP request timeout.

## 1.4.1 - 2026-07-27

### Added

- Added `sf flow run --rollback` for one active, directly invocable autolaunched Flow. It validates inputs, executes
  the Flow through Execute Anonymous Apex, rolls back database changes, retrieves the related Salesforce ApexLog using
  an exact per-run correlation marker and displays parsed Flow events.
- Added production confirmation, configurable debug detail, structured and raw-log file output, value redaction and
  CI failure control for rollback execution.
- Added `sf flow run --rollback --dry-run` to validate rollback eligibility, inputs, org context and tracing-object
  permissions, including ApexLog query and retrieval access, without executing Apex, creating temporary trace records
  or running the Flow. It accepts
  `--raw-log-file` and validates that destination without creating a file because there is no dry-run log.

### Safety and compatibility

- Rollback uses an Apex savepoint and verified completion markers. It affects database work in the current transaction
  only, can prevent callouts from running and cannot reverse external effects committed by another transaction.
- Temporary DebugLevel and TraceFlag configuration is removed after normal execution and handled errors. An existing
  active `USER_DEBUG` TraceFlag is snapshotted, temporarily updated and restored only if no concurrent process changed
  it; incomplete cleanup is reported explicitly. Forced process termination can still require manual cleanup.
- Structured and raw-log destinations are validated before Salesforce execution and cannot resolve to the same file.
  Rollback dry runs may write their structured result but never create the raw-log file. Rollback is reported as
  confirmed only when its correlated marker is present.
- Rollback dry-run and execution reject generated Execute Anonymous requests that cannot fit safely below
  Salesforce's 16 KB combined REST URI-and-header limit.
- Complete raw debug logs are never shown by default. `--raw-log-file` and `--show-values` can expose sensitive Flow
  values and must be handled accordingly. Newly created raw-log files use owner-only permissions on POSIX systems.
- Production-org and rollback transport failures expose only validated status codes and do not retain raw Salesforce
  transport errors as causes.
- Flow debugging is restricted to the active version of an autolaunched Flow without a record trigger. It does not
  use private Flow Builder endpoints or simulate record-triggered, scheduled, screen, wait-element, arbitrary-version
  or run-as-user debugging.

## 1.4.0 - 2026-07-27

### Added

- Added `sf flow run` for supported invocation of active autolaunched Flows, with Zod-validated inputs, input files,
  up to 200 invocations in one REST action request, response count and version guards, output files, dry-run
  validation, production confirmation, deliberately withheld Salesforce error messages, best-effort key-based value
  redaction, one request-level duration and CI failure control.
- Added `sf flow delete-version` with dry-run-by-default plans, active/latest protection, permission preflight,
  concurrency guards and post-deletion verification.
- Added `sf flow check` to aggregate lint, dependency, subflow, version-state and metrics findings for CI, with
  selectable checks, recursive traversal, severity thresholds, human and SARIF output.
- Added `sf flow metrics` for factual complexity measurements including elements, SCC-derived path-depth and
  loop-nesting upper bounds, DML, fault coverage, resources, references, fan-in, fan-out and reachability, plus
  optional runtime telemetry queried through the Data 360 Connect REST SQL Query API with an availability preflight
  and configurable reporting window.
- Added `sf flow bundle` to export a Flow and its complete recursively resolved subflow source set with deployable
  metadata, `package.xml`, selected-version manifest, dependency report and external dependency list. Incomplete
  traversal is refused, while overwrite uses per-root ownership checks, confined regular-file targets, staged writes,
  stale-file reconciliation and rollback.
- Added lint rule selection, exclusions, severity-based CI failures, SARIF output, report files and baselines scoped
  to the qualified Flow identity that separate existing findings from new findings.
- Added repeatable Flow list filters, configurable sorting and result limits.
- Added latest-version optimistic concurrency guards to activation, deactivation and pruning.
- Added last-modified date filters to Flow version listings.
- Added stable-path exclusions and summary, unified and Markdown output to Flow comparison.
- Added component exclusions and table, tree, Mermaid and Graphviz DOT output to dependency reporting.

### Safety and compatibility

- Flow invocation is restricted to active autolaunched Flows and warns about DML, callouts, emails and other side
  effects. Production execution requires explicit confirmation. Multiple invocations use one REST request but are not
  guaranteed to be all-or-none, and an uncertain transport failure is not retried automatically.
- Numeric Flow inputs accept JSON decimal notation only. Unsafe whole numbers, fractional values with more than 15
  significant digits, negative zero and loss-prone numeric tokens in JSON input files are rejected before execution.
- `sf flow run --dry-run` validates eligibility, inputs, types and action access without claiming to predict runtime
  success. The active version is rechecked immediately before invocation, while Salesforce's returned version remains
  authoritative.
- Flow linting and aggregated checks share a bounded Salesforce request budget across root Flows and referenced
  subflows to avoid unbounded request bursts.
- Flow version date filters reject impossible calendar dates. Native `Temporal` is used when available, with
  `@js-temporal/polyfill` providing the same validation contract on currently supported Node.js releases.
- Data Cloud preflight checks every required Flow, Flow Version and Flow Run DMO. An absent selected Flow/version
  record after successful DMO access is reported as unavailable; DMO capability/access, permission, query and
  response failures are reported as failed. Runtime records are scoped to the authenticated source organisation.
- The production dependency tree resolves the patched `brace-expansion` release through an in-range direct pin of
  oclif's existing transitive dependency.
- `sf flow debug` is not included because the requested trace, rollback, run-as and record-trigger behaviour does not
  have a verified supported Salesforce interface.
- Salesforce CLI's existing `sf flow run test` and `sf flow get test` commands remain the supported Flow test runner;
  this plugin does not duplicate them.

## 1.3.0 - 2026-07-26

### Added

- Added `sf flow list` to inventory Flow definitions with their labels, types, namespaces, active and latest versions, status and last-modified dates.
- Added `sf flow lint` checks for unreachable elements, missing fault paths, DML inside loops, hard-coded Salesforce IDs, inactive or missing subflows and unused resources.
- Added `sf flow export` to write an active, latest or numbered Flow version as deployable Metadata API XML, defaulting the exported status to Draft.
- Added cross-org `sf flow compare` support with explicit source and destination orgs.
- Added Flow audit filters for process type and namespace.
- Added selectable `sf flow describe` sections for elements, resources, references, inputs and outputs.

### Changed

- Dependency queries now guard Salesforce's 2,000-record query cap per traversal direction and depth, fail safely when results may be truncated and support an explicit `--allow-truncated` override.

## 1.2.0 - 2026-07-26

### Added

- Added `sf flow describe` for Flow resources, elements, Apex actions, subflows and referenced objects.
- Added `sf flow graph` with Mermaid and Graphviz DOT output.
- Added optional recursive subflow expansion with visited-definition and configurable depth limits.
- Added active-or-latest subflow version selection, defaulting to active with latest fallback.
- Added optional variable and formula annotations to generated graphs.
- Added semantic Mermaid and DOT styling with named or hex colour overrides and configurable typography.
- Added automatic or explicit graph layout, wrapped labels, optional legends, semantic connector styling and richer element shapes.
- Added safe Mermaid and DOT source-file output with `sf flow graph --output-file`.
- Added automatic Salesforce-style progress output to every Flow command, with contextual Flow and version details and suppression in JSON mode.
- Added point-in-time Tooling API permission preflights for real and dry-run Flow mutations.
- Added definition-level recursive dependency traversal, component-type filtering and CI failure controls.
- Added scoped Flow comparisons, order-insensitive comparison and CI failure controls.
- Added Flow audit name filtering, inactive-version thresholds, age filtering and CI failure controls.
- Added Flow version status, date, limit, sort and order filters.
- Added prune age and status filters with explicit keep and ignore protections.
- Added active-version concurrency guards to activation, deactivation and pruning.

## 1.1.0 - 2026-07-25

### Added

- Added `sf flow versions` with active/latest markers and version timestamps.
- Added verified, idempotent `sf flow deactivate` with dry-run support.
- Added org-wide `sf flow audit` for inactive, behind, Draft and Obsolete Flow states.
- Added dry-run-by-default `sf flow prune` with active/latest protection and verified deletion.
- Added creation-date and last-modified-date retention ordering.
- Added repeatable `--keep-version` retention within the keep quota.
- Added repeatable, invocation-scoped `--ignore` protection outside the keep quota.
- Added `sf flow dependencies` for indexed incoming and outgoing metadata dependencies.
- Added `sf flow compare` for stable structural comparisons between Flow versions.

## 1.0.0 - 2026-07-25

### Added

- Added `sf flow activate`.
- Added explicit version and `latest` selection.
- Added namespace disambiguation and Salesforce API version override support.
- Added dry-run and idempotent activation behaviour.
- Added stable JSON output and named error codes.
- Added post-update Tooling API verification.
- Added Zod validation for Flow names, Salesforce identifiers, version numbers, and untrusted Salesforce responses.

### Compatibility

- Requires Node.js 22.19 or later.
- Uses the Salesforce CLI external-plugin architecture with ESM TypeScript.
