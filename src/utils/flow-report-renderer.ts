/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { FlowComparisonChange } from '../types/flow-analysis.js';
import type { FlowReportEntry, FlowReportFinding, FlowReportResult } from '../types/flow-report.js';
import type { FlowRunContext } from '../types/flow-run-mode.js';
import type { FlowTriggerOrderEntry, FlowTriggerOrderGroup } from '../types/flow-trigger-order.js';

/** GitHub refuses comments over 65,536 characters, so long lists are cut short. JSON output keeps everything. */
const MAX_PARTS_PER_FLOW = 20;
const MAX_ROWS = 50;

const CONTEXT_LABELS: Readonly<Record<FlowRunContext, string>> = {
  'system-without-sharing': 'system, without sharing',
  'system-with-sharing': 'system, with sharing',
  user: 'user',
  'launch-dependent': 'depends on what launches it',
  unknown: 'unknown mode',
};

/** Metadata is written by other people: keep it from adding table cells, HTML, links or mentions. */
function plain(value: string): string {
  return value
    .replaceAll(/\s+/gu, ' ')
    .replaceAll(/[\\|`*_[\]<>#~]/gu, (character) => `\\${character}`)
    .replaceAll('@', '@\u200B');
}

function code(value: string): string {
  const text = value.replaceAll(/\s+/gu, ' ').replaceAll('`', "'").replaceAll('|', '\\|');
  return `\`${text}\``;
}

function codeList(values: ReadonlyArray<string>): string {
  return values.map(code).join(', ');
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

function table(headings: string[], rows: string[][]): string[] {
  const shown = rows.slice(0, MAX_ROWS);
  return [
    `| ${headings.join(' | ')} |`,
    `| ${headings.map(() => '---').join(' | ')} |`,
    ...shown.map((row) => `| ${row.join(' | ')} |`),
    ...(rows.length > shown.length ? ['', `${rows.length - shown.length} more not shown.`] : []),
  ];
}

function section(title: string, lines: string[]): string[] {
  return lines.length === 0 ? [] : ['', `## ${title}`, '', ...lines];
}

function runsInSystemContext({ runMode }: FlowReportEntry): boolean {
  return runMode?.context.startsWith('system-') === true;
}

function attentionNotes(flow: FlowReportEntry): string[] {
  const name = `**${code(flow.flow)}**`;
  const callers = codeList(flow.parents);
  const { runMode, runModeChange } = flow;
  return [
    ...(flow.kind === 'removed' && flow.parents.length > 0
      ? [`${name} was removed, but these Flows depend on it: ${callers}.`]
      : []),
    ...(flow.interfaceChanged
      ? [
          `${name} has different inputs or outputs.${
            flow.parents.length === 0 ? '' : ` Check the Flows that depend on it: ${callers}.`
          }`,
        ]
      : []),
    ...(runModeChange === undefined
      ? []
      : [
          `${name} now runs as: ${CONTEXT_LABELS[runModeChange.to.context]}. Before: ${
            CONTEXT_LABELS[runModeChange.from.context]
          }.`,
        ]),
    ...(flow.kind === 'added' && runMode !== null && runsInSystemContext(flow)
      ? [`${name} is new and runs as: ${CONTEXT_LABELS[runMode.context]}.`]
      : []),
  ];
}

function groupLabel({ object, event, phase }: FlowTriggerOrderGroup): string {
  return `${code(object)} ${event}, ${phase}`;
}

function undecidedNotes(groups: ReadonlyArray<FlowTriggerOrderGroup>): string[] {
  return groups
    .filter((group) => !group.ordered)
    .map((group) => {
      const undecided = group.flows.filter((flow) => flow.basis === 'activation-date').map((flow) => flow.flow);
      return `${groupLabel(group)}: these Flows have no trigger order, so which runs first is unclear: ${codeList(
        undecided
      )}.`;
    });
}

function attention(result: FlowReportResult): string[] {
  return [...result.flows.flatMap(attentionNotes), ...undecidedNotes(result.triggerOrder)].map((note) => `- ${note}`);
}

/** Group property changes by the element or setting they belong to, since one edit can touch many properties. */
function changedParts(changes: ReadonlyArray<FlowComparisonChange>): Map<string, string> {
  const parts = new Map<string, string>();
  for (const { path, kind } of changes) {
    const element = /^\$\.(\w+)\[name=("(?:[^"\\]|\\.)*")\](.*)$/u.exec(path);
    const setting = /^\$\.(\w+)/u.exec(path)?.[1] ?? path;
    const label =
      element?.[2] === undefined ? code(setting) : `${code(String(JSON.parse(element[2])))} in ${code(setting)}`;
    const whole = element === null ? path === `$.${setting}` : element[3] === '';
    parts.set(label, whole ? kind : 'changed');
  }
  return parts;
}

function changeDetails(flow: FlowReportEntry): string[] {
  if (flow.kind !== 'changed') {
    return [];
  }
  const parts = [...changedParts(flow.changes)];
  const lines =
    parts.length === 0
      ? ['Only the layout, End elements or file location changed.']
      : parts.slice(0, MAX_PARTS_PER_FLOW).map(([label, kind]) => `- ${kind}: ${label}`);
  const hidden = parts.length - MAX_PARTS_PER_FLOW;
  return ['', `### ${code(flow.flow)}`, '', ...lines, ...(hidden > 0 ? [`- ${hidden} more not shown.`] : [])];
}

function flowRow(flow: FlowReportEntry): string[] {
  return [
    code(flow.flow),
    flow.kind,
    flow.status === null ? '-' : plain(flow.status),
    flow.runMode === null ? '-' : CONTEXT_LABELS[flow.runMode.context],
    String(flow.parents.length),
  ];
}

function flowSection(flows: ReadonlyArray<FlowReportEntry>): string[] {
  return flows.length === 0
    ? []
    : [
        ...table(['Flow', 'Change', 'Status', 'Runs as', 'Parent Flows'], flows.map(flowRow)),
        ...flows.slice(0, MAX_ROWS).flatMap(changeDetails),
      ];
}

const ORDER_REASONS: Readonly<Record<FlowTriggerOrderEntry['basis'], (flow: FlowTriggerOrderEntry) => string>> = {
  'trigger-order': (flow) => String(flow.triggerOrder),
  'api-name': (flow) => `${String(flow.triggerOrder)} (shared, so API name decides)`,
  'activation-date': () => 'none',
  'later-paths': () => 'runs later',
};

function triggerOrderSection(groups: ReadonlyArray<FlowTriggerOrderGroup>): string[] {
  const rows = groups.flatMap((group) =>
    group.flows.map((flow) => [
      groupLabel(group),
      String(flow.position ?? '?'),
      code(flow.flow),
      ORDER_REASONS[flow.basis](flow),
    ])
  );
  return rows.length === 0 ? [] : table(['Runs on', 'Position', 'Flow', 'Trigger order'], rows);
}

function findingRow(finding: FlowReportFinding): string[] {
  return [
    finding.severity,
    code(finding.flow),
    finding.line === null ? '-' : String(finding.line),
    code(finding.code),
    plain(finding.message),
  ];
}

function overview({ flows, linted, errors, warnings }: FlowReportResult): string {
  const count = (kind: FlowReportEntry['kind']): number => flows.filter((flow) => flow.kind === kind).length;
  const lint = linted ? '' : ' Lint was not run.';
  return flows.length === 0
    ? 'No Flows changed.'
    : `Flows: ${count('added')} added, ${count('changed')} changed, ${count('removed')} removed. Findings: ${plural(
        errors,
        'error'
      )}, ${plural(warnings, 'warning')}.${lint}`;
}

export function renderFlowReport(result: FlowReportResult): string {
  const errorsFirst = [...result.findings].sort((left, right) => left.severity.localeCompare(right.severity));
  const findings =
    errorsFirst.length === 0 ? [] : table(['Severity', 'Flow', 'Line', 'Rule', 'Message'], errorsFirst.map(findingRow));
  return [
    '# Flow changes',
    '',
    overview(result),
    '',
    `Compared with ${code(result.base)} at ${code(result.baseCommit.slice(0, 7))}.`,
    ...section('Needs attention', attention(result)),
    ...section('Changed Flows', flowSection(result.flows)),
    ...section('Trigger order', triggerOrderSection(result.triggerOrder)),
    ...section('Findings', findings),
  ].join('\n');
}
