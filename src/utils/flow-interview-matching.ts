/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { FlowInterviewEntry, FlowInterviewRecord, FlowInterviewVersion } from '../types/flow-interview.js';
import type { FlowDefinition, FlowVersion } from '../types/flow.js';
import { qualifiedFlowName } from './flow-state.js';

const PAUSED_STATUSES = new Set(['Paused', 'VersionPaused']);

export interface FlowVersionOwner {
  definition: FlowDefinition;
  version: FlowVersion;
}

/** Interviews and Flow versions can refer to each other by either form of the same ID. */
export function shortSalesforceId(id: string): string {
  return id.slice(0, 15);
}

/** Name the Flow version each interview runs on. An interview whose version cannot be read keeps null names. */
export function describeInterviews(
  records: ReadonlyArray<FlowInterviewRecord>,
  owners: ReadonlyArray<FlowVersionOwner>
): FlowInterviewEntry[] {
  const byVersion = new Map(owners.map((owner) => [shortSalesforceId(owner.version.id), owner]));
  return records.map(({ versionId, ...record }) => {
    const owner = versionId === null ? undefined : byVersion.get(shortSalesforceId(versionId));
    return owner === undefined
      ? { ...record, flow: null, versionNumber: null, versionStatus: null, active: false }
      : {
          ...record,
          flow: qualifiedFlowName(owner.definition.apiName, owner.definition.namespace),
          versionNumber: owner.version.versionNumber,
          versionStatus: owner.version.status,
          active: owner.version.id === owner.definition.activeVersionId,
        };
  });
}

function summarise(interviews: ReadonlyArray<FlowInterviewEntry>, first: FlowInterviewEntry): FlowInterviewVersion {
  const { flow, versionNumber, versionStatus, active } = first;
  return {
    flow,
    versionNumber,
    versionStatus,
    active,
    interviews: interviews.length,
    paused: interviews.filter(({ status }) => PAUSED_STATUSES.has(status)).length,
    failed: interviews.filter(({ status }) => status === 'Error').length,
    oldestDate: interviews.reduce(
      (oldest, { lastModifiedDate }) => (Date.parse(lastModifiedDate) < Date.parse(oldest) ? lastModifiedDate : oldest),
      first.lastModifiedDate
    ),
  };
}

/** Count interviews for each Flow version, in Flow and version order. */
export function summariseInterviews(interviews: ReadonlyArray<FlowInterviewEntry>): FlowInterviewVersion[] {
  const groups = new Map<string, FlowInterviewEntry[]>();
  for (const interview of interviews) {
    const key = JSON.stringify([interview.flow, interview.versionNumber]);
    groups.set(key, [...(groups.get(key) ?? []), interview]);
  }
  return [...groups.values()]
    .flatMap((group) => (group[0] === undefined ? [] : [summarise(group, group[0])]))
    .sort(
      (left, right) =>
        (left.flow ?? '').localeCompare(right.flow ?? '') || (left.versionNumber ?? 0) - (right.versionNumber ?? 0)
    );
}
