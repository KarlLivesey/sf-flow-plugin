/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { FlowInterviewBlocker, FlowInterviewGateway } from '../types/flow-interview.js';
import type { FlowVersion } from '../types/flow.js';
import { shortSalesforceId } from './flow-interview-matching.js';

type VersionReference = Pick<FlowVersion, 'id' | 'versionNumber'>;

/**
 * Find versions that Salesforce will refuse to delete because interviews remain on them, whatever their status.
 * Returns null when interviews cannot be read, which must not stop a deletion that Salesforce itself may allow.
 */
export async function findInterviewBlockers(
  gateway: FlowInterviewGateway | undefined,
  versions: ReadonlyArray<VersionReference>
): Promise<FlowInterviewBlocker[] | null> {
  if (gateway === undefined) {
    return null;
  }
  const records = await gateway.findByVersions(versions.map(({ id }) => id)).catch(() => null);
  if (records === null) {
    return null;
  }
  return versions.flatMap(({ id, versionNumber }) => {
    const interviews = records.filter(
      ({ versionId }) => versionId !== null && shortSalesforceId(versionId) === shortSalesforceId(id)
    ).length;
    return interviews === 0 ? [] : [{ versionNumber, interviews }];
  });
}

export function interviewBlockerMessage(flow: string, blockers: ReadonlyArray<FlowInterviewBlocker>): string {
  const versions = blockers.map(
    ({ versionNumber, interviews }) =>
      `version ${versionNumber} (${interviews} ${interviews === 1 ? 'interview' : 'interviews'})`
  );
  return (
    `Salesforce will not delete Flow "${flow}" ${versions.join(', ')} while interviews remain. Nothing was deleted. ` +
    'Review them with "sf flow interviews", then let them finish or remove them with "sf flow delete-interviews".'
  );
}
