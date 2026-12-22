/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { Flags } from '@salesforce/sf-plugins-core';

import type { FlowInterviewEntry, FlowInterviewStatus } from '../types/flow-interview.js';

const STATUSES: FlowInterviewStatus[] = ['Paused', 'VersionPaused', 'Error', 'Running', 'Completed'];

export const interviewStatusFlag = Flags.custom<FlowInterviewStatus>({
  multiple: true,
  options: STATUSES,
  summary: 'Select interviews with this status. Repeat the flag to select several.',
});

export function interviewFlowName(flow: string | null): string {
  return flow ?? '(unknown Flow)';
}

export const interviewColumns = [
  { key: 'id' as const, name: 'Interview ID' },
  { key: 'flow' as const, name: 'Flow' },
  { key: 'version' as const, name: 'Version' },
  { key: 'status' as const, name: 'Status' },
  { key: 'element' as const, name: 'Element' },
  { key: 'reason' as const, name: 'Pause reason' },
  { key: 'owner' as const, name: 'Owner' },
  { key: 'changed' as const, name: 'Last changed' },
];

export function interviewRows(
  interviews: ReadonlyArray<FlowInterviewEntry>
): Array<Record<(typeof interviewColumns)[number]['key'], string>> {
  return interviews.map((interview) => ({
    id: interview.id,
    flow: interviewFlowName(interview.flow),
    version: interview.versionNumber === null ? '-' : String(interview.versionNumber),
    status: interview.status,
    element: interview.currentElement ?? '-',
    reason: interview.pauseReason ?? '-',
    owner: interview.owner ?? '-',
    changed: interview.lastModifiedDate,
  }));
}
