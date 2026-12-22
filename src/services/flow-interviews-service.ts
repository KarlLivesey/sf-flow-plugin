/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { flowVersionNotFound } from '../errors/flow-errors.js';
import { flowInterviewsFailed } from '../errors/flow-release-errors.js';
import { positiveFlowVersionSchema } from '../schemas/flow.js';
import type {
  FlowInterviewEntry,
  FlowInterviewGateway,
  FlowInterviewSelection,
  FlowInterviewsRequest,
  FlowInterviewsResult,
} from '../types/flow-interview.js';
import type { FlowDefinition, FlowDefinitionGateway } from '../types/flow.js';
import { describeInterviews, summariseInterviews, type FlowVersionOwner } from '../utils/flow-interview-matching.js';
import { noFlowProgress, type FlowProgressReporter } from '../utils/flow-progress.js';
import { selectFlowDefinition } from '../utils/flow-state.js';

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

export interface FlowInterviewGateways {
  flows: FlowDefinitionGateway;
  interviews: FlowInterviewGateway;
}

/** Load every version of the named Flows, or of every Flow when none are named. */
export async function loadVersionOwners(
  gateway: FlowDefinitionGateway,
  { apiNames, namespace }: Pick<FlowInterviewSelection, 'apiNames' | 'namespace'>
): Promise<FlowVersionOwner[]> {
  if (apiNames.length > 0) {
    const owners = [...new Set(apiNames)].map(async (apiName) => {
      const lookup = namespace === undefined ? { apiName } : { apiName, namespace };
      const definition = selectFlowDefinition(apiName, await gateway.findDefinitions(lookup));
      return (await gateway.findVersions(definition.id)).map((version) => ({ definition, version }));
    });
    return (await Promise.all(owners)).flat();
  }
  const [definitions, versions] = await Promise.all([gateway.findAllDefinitions(), gateway.findAllVersions()]);
  const byId = new Map<string, FlowDefinition>(definitions.map((definition) => [definition.id, definition]));
  return versions.flatMap((version) => {
    const definition = byId.get(version.definitionId);
    return definition === undefined || (namespace !== undefined && definition.namespace !== namespace)
      ? []
      : [{ definition, version }];
  });
}

function assertPositive(olderThanDays: number | undefined): void {
  if (olderThanDays !== undefined && !positiveFlowVersionSchema.safeParse(olderThanDays).success) {
    throw flowInterviewsFailed('--older-than must be a positive whole number of days.');
  }
}

function selectVersions(
  owners: ReadonlyArray<FlowVersionOwner>,
  { apiNames, flowVersions }: FlowInterviewSelection
): ReadonlyArray<FlowVersionOwner> {
  if (flowVersions.length === 0) {
    return owners;
  }
  const [apiName] = apiNames;
  if (apiName === undefined || new Set(apiNames).size !== 1) {
    throw flowInterviewsFailed('Name exactly one Flow with --api-name when using --flow-version.');
  }
  const missing = flowVersions.find((number) => !owners.some(({ version }) => version.versionNumber === number));
  if (missing !== undefined) {
    throw flowVersionNotFound(apiName, missing);
  }
  return owners.filter(({ version }) => flowVersions.includes(version.versionNumber));
}

/** Find the interviews a selection matches, longest waiting first. */
export async function selectInterviews(
  gateways: FlowInterviewGateways,
  selection: FlowInterviewSelection,
  { progress, now }: { progress: FlowProgressReporter; now: Date }
): Promise<FlowInterviewEntry[]> {
  assertPositive(selection.olderThanDays);
  const scope = selection.apiNames.length === 0 ? 'all Flows' : selection.apiNames.join(', ');
  progress('loading-versions', `${scope} (all versions)`);
  const owners = selectVersions(await loadVersionOwners(gateways.flows, selection), selection);
  progress('loading-interviews', scope);
  const records =
    selection.apiNames.length === 0
      ? await gateways.interviews.findAll()
      : await gateways.interviews.findByVersions(owners.map(({ version }) => version.id));
  const statuses = new Set<string>(selection.statuses);
  const cutoff = now.getTime() - (selection.olderThanDays ?? 0) * MILLISECONDS_PER_DAY;
  return describeInterviews(records, owners)
    .filter(({ flow }) => selection.namespace === undefined || flow !== null)
    .filter(({ status }) => statuses.size === 0 || statuses.has(status))
    .filter(({ lastModifiedDate }) => selection.olderThanDays === undefined || Date.parse(lastModifiedDate) < cutoff)
    .sort((left, right) => Date.parse(left.lastModifiedDate) - Date.parse(right.lastModifiedDate));
}

export class FlowInterviewsService {
  public constructor(
    private readonly gateways: FlowInterviewGateways,
    private readonly now: () => Date = (): Date => new Date()
  ) {}

  public async list(
    request: FlowInterviewsRequest,
    progress: FlowProgressReporter = noFlowProgress
  ): Promise<FlowInterviewsResult> {
    const interviews = await selectInterviews(this.gateways, request, { progress, now: this.now() });
    return {
      targetOrg: request.targetOrg,
      total: interviews.length,
      versions: summariseInterviews(interviews),
      interviews,
    };
  }
}
