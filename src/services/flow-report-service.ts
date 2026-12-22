/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { FlowCheckFinding } from '../types/flow-check.js';
import type { FlowDocument } from '../types/flow-document.js';
import type { FlowLintFinding } from '../types/flow-lint.js';
import type { FlowReportEntry, FlowReportFinding, FlowReportResult } from '../types/flow-report.js';
import type { FlowSource } from '../types/flow-source.js';
import type { FlowTriggerOrderGroup } from '../types/flow-trigger-order.js';
import { boundedMap } from '../utils/bounded-map.js';
import { calledFlows, flowCallerPaths, type FlowCallNode } from '../utils/flow-callers.js';
import { compareFlowMetadata } from '../utils/flow-metadata-diff.js';
import type { FlowProgressReporter } from '../utils/flow-progress.js';
import { flowRunMode, flowRunModeChange } from '../utils/flow-run-mode.js';
import { decodeFlowSource } from '../utils/flow-source-xml.js';
import { qualifiedFlowName } from '../utils/flow-state.js';
import { flowRecordTrigger } from '../utils/flow-trigger-order.js';
import { changedFlowFiles, readGitFile, resolveGitMergeBase } from './flow-git-changes.js';
import { checkFlowSourceDirectory } from './flow-source-analysis-service.js';
import {
  loadFlowSourceDirectory,
  verifyFlowSourceDirectory,
  type FlowSourceDirectory,
} from './flow-source-directory-service.js';
import { parseFlowSourceContent, type FlowSourceContent } from './flow-source-service.js';
import { inspectFlowTriggerOrder } from './flow-trigger-order-service.js';
import type { SalesforceCodeAnalyzerFlowService } from './salesforce-code-analyzer-flow-service.js';

const GIT_READ_CONCURRENCY = 4;

export interface FlowReportRequest {
  sourceDirectory: string;
  base: string;
  /** Omitted to leave linting out. */
  lint?: { prepare: () => Promise<void>; analyzer: Pick<SalesforceCodeAnalyzerFlowService, 'analyse'> };
  progress: FlowProgressReporter;
}

/** A Flow that differs from the base commit. At least one side is always present. */
interface ChangedFlow {
  name: string;
  file: string;
  before: FlowSourceContent | undefined;
  after: FlowSource | undefined;
}

function sourceName(source: Pick<FlowSource, 'apiName' | 'namespace'>): string {
  return qualifiedFlowName(source.apiName, source.namespace);
}

/** Pair each changed name with both of its versions, so a file moved between folders is one change. */
async function loadChangedFlows(directory: FlowSourceDirectory, commit: string): Promise<ChangedFlow[]> {
  const { root, files } = await changedFlowFiles(directory.directory, commit);
  const current = new Map(directory.sources.map((source) => [sourceName(source), source]));
  const names = [...new Set(files.map((file) => file.name))].sort();
  return boundedMap(names, GIT_READ_CONCURRENCY, async (name) => {
    const matching = files.filter((file) => file.name === name);
    const old = matching.find((file) => file.existedBefore);
    const file = (matching.find((item) => !item.existedBefore) ?? old)?.path ?? name;
    const before =
      old === undefined
        ? undefined
        : await parseFlowSourceContent(old.path, decodeFlowSource(await readGitFile(root, commit, old.path), old.path));
    return { name, file, before, after: current.get(name) };
  });
}

function callGraph(directory: FlowSourceDirectory): FlowCallNode[] {
  return directory.sources.map((source) => ({
    name: sourceName(source),
    calls: calledFlows(source.metadata, source.namespace),
  }));
}

function reportEntry({ name, file, before, after }: ChangedFlow, calls: ReadonlyArray<FlowCallNode>): FlowReportEntry {
  const parents = [...flowCallerPaths(calls, [name]).keys()].sort();
  const common = { flow: name, file, parents };
  if (after === undefined) {
    return { ...common, kind: 'removed', status: null, changes: [], interfaceChanged: false, runMode: null };
  }
  const current = { ...common, status: after.description.status, runMode: flowRunMode(after.metadata) };
  if (before === undefined) {
    return { ...current, kind: 'added', changes: [], interfaceChanged: false };
  }
  const runModeChange = flowRunModeChange(before.metadata, after.metadata);
  return {
    ...current,
    kind: 'changed',
    changes: compareFlowMetadata(before.metadata, after.metadata, {
      includeStatus: true,
      ignoreEndElements: true,
    }).filter(({ path }) => !/\.location[XY]$/u.test(path)),
    interfaceChanged: compareFlowMetadata(before.metadata, after.metadata, { interfaceOnly: true }).length > 0,
    ...(runModeChange === undefined ? {} : { runModeChange }),
  };
}

function isTriggerChanged({ before, after }: ChangedFlow): boolean {
  const trigger = after === undefined ? undefined : flowRecordTrigger(after.metadata);
  const previous = before === undefined ? undefined : flowRecordTrigger(before.metadata);
  return trigger !== undefined && JSON.stringify(trigger) !== JSON.stringify(previous);
}

function affectedTriggerOrder(
  directory: FlowSourceDirectory,
  changed: ReadonlyArray<ChangedFlow>
): FlowTriggerOrderGroup[] {
  const names = new Set(changed.filter(isTriggerChanged).map(({ name }) => name));
  const documents = directory.sources.map(
    ({ metadata, description, sourceFile }): FlowDocument => ({ metadata, description, sourceFile, targetOrg: null })
  );
  return inspectFlowTriggerOrder(documents, { objects: [], events: [] }).groups.filter(
    ({ flows }) => flows.length > 1 && flows.some(({ flow }) => names.has(flow))
  );
}

/** Absolute paths stay out of the report, because it is written to be posted publicly. */
function reportFinding(finding: FlowCheckFinding): FlowReportFinding {
  return {
    flow: qualifiedFlowName(finding.apiName, finding.namespace),
    check: finding.check,
    code: finding.code,
    severity: finding.severity,
    message: finding.message,
    element: finding.path,
    line: finding.locations?.find((location) => location.primary)?.startLine ?? null,
  };
}

async function lintChanged(
  directory: FlowSourceDirectory,
  roots: ReadonlyArray<FlowSource>,
  { lint, progress }: FlowReportRequest
): Promise<FlowLintFinding[]> {
  if (lint === undefined || roots.length === 0) {
    return [];
  }
  await lint.prepare();
  progress('running-code-analyzer', `${roots.length} changed Flows`);
  return lint.analyzer.analyse({
    sourceFile: directory.directory,
    targets: roots.map((source) => source.sourceFile),
    rules: [],
    excludedRules: [],
  });
}

/** Lint only what changed, but also check parents, which a removed or renamed Flow can break. */
async function reportFindings(
  directory: FlowSourceDirectory,
  flows: ReadonlyArray<FlowReportEntry>,
  request: FlowReportRequest
): Promise<FlowReportFinding[]> {
  const changed = new Set(flows.map(({ flow }) => flow));
  const checked = new Set(flows.flatMap(({ flow, parents }) => [flow, ...parents]));
  const roots = directory.sources.filter((source) => changed.has(sourceName(source)));
  const callers = directory.sources.filter((source) => checked.has(sourceName(source)));
  const lintFindings = await lintChanged(directory, roots, request);
  await verifyFlowSourceDirectory(directory);
  const options = { excluded: [], recursive: false, maxDepth: 0, lintFindings };
  return [
    ...checkFlowSourceDirectory(directory, { ...options, checks: ['lint'], roots }).findings,
    ...checkFlowSourceDirectory(directory, { ...options, checks: ['subflows'], roots: callers }).findings,
  ].map(reportFinding);
}

/** Describe the Flow changes on this branch since it left the base branch, without an org. */
export async function reportFlowChanges(request: FlowReportRequest): Promise<FlowReportResult> {
  const { base, progress } = request;
  progress('loading-source', request.sourceDirectory);
  const directory = await loadFlowSourceDirectory(request.sourceDirectory);
  const baseCommit = await resolveGitMergeBase(directory.directory, base);
  progress('comparing-metadata', `${base} (${baseCommit.slice(0, 7)})`);
  const changed = await loadChangedFlows(directory, baseCommit);
  const calls = callGraph(directory);
  const flows = changed.map((flow) => reportEntry(flow, calls));
  const findings = await reportFindings(directory, flows, request);
  return {
    base,
    baseCommit,
    linted: request.lint !== undefined,
    flows,
    triggerOrder: affectedTriggerOrder(directory, changed),
    findings,
    errors: findings.filter(({ severity }) => severity === 'error').length,
    warnings: findings.filter(({ severity }) => severity === 'warning').length,
  };
}
