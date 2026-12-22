/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { flowDeleteInterviewsFailed } from '../errors/flow-release-errors.js';
import type {
  FlowDeleteInterviewsRequest,
  FlowDeleteInterviewsResult,
  FlowInterviewDeletion,
  FlowInterviewEntry,
} from '../types/flow-interview.js';
import { describeInterviews, shortSalesforceId } from '../utils/flow-interview-matching.js';
import { noFlowProgress, type FlowProgressReporter, withFlowProgressStage } from '../utils/flow-progress.js';
import { loadVersionOwners, selectInterviews, type FlowInterviewGateways } from './flow-interviews-service.js';

interface DeletionPlan {
  interviews: FlowInterviewEntry[];
  skippedActive: number;
  skippedRunning: number;
}

type DeletionOutcome = Pick<FlowDeleteInterviewsResult, 'deleted' | 'alreadyGone' | 'failures'>;

function validateRequest(request: FlowDeleteInterviewsRequest): void {
  if ((request.interviewIds.length === 0) === (request.apiNames.length === 0)) {
    throw flowDeleteInterviewsFailed('Select interviews with either --api-name or --interview-id.');
  }
}

/** Leave out live work that the request did not ask for by version, status or interview ID. */
function planByFlow(selected: FlowInterviewEntry[], request: FlowDeleteInterviewsRequest): DeletionPlan {
  const inScope = selected.filter(({ active }) => !active || request.flowVersions.length > 0);
  const interviews = inScope.filter(({ status }) => status !== 'Running' || request.statuses.includes('Running'));
  return {
    interviews,
    skippedActive: selected.length - inScope.length,
    skippedRunning: inScope.length - interviews.length,
  };
}

function sortOutcome(attempts: ReadonlyArray<FlowInterviewDeletion>, remaining: ReadonlySet<string>): DeletionOutcome {
  const gone = attempts.filter(({ id }) => !remaining.has(id));
  return {
    deleted: gone.filter(({ error }) => error === null).map(({ id }) => id),
    alreadyGone: gone.filter(({ error }) => error !== null).map(({ id }) => id),
    failures: attempts
      .filter(({ id }) => remaining.has(id))
      .map(({ id, error }) => ({ id, error: error ?? 'Salesforce still returns this interview after deleting it.' })),
  };
}

export class FlowDeleteInterviewsService {
  public constructor(
    private readonly gateways: FlowInterviewGateways,
    private readonly now: () => Date = (): Date => new Date()
  ) {}

  public async deleteInterviews(
    request: FlowDeleteInterviewsRequest,
    progress: FlowProgressReporter = noFlowProgress
  ): Promise<FlowDeleteInterviewsResult> {
    validateRequest(request);
    const plan = await this.plan(request, progress);
    const outcome = await this.execute(plan, request, progress);
    return {
      targetOrg: request.targetOrg,
      plannedDeletions: plan.interviews,
      ...outcome,
      skippedActive: plan.skippedActive,
      skippedRunning: plan.skippedRunning,
      changed: outcome.deleted.length > 0,
      dryRun: request.dryRun,
    };
  }

  private async plan(request: FlowDeleteInterviewsRequest, progress: FlowProgressReporter): Promise<DeletionPlan> {
    if (request.interviewIds.length === 0) {
      return planByFlow(await selectInterviews(this.gateways, request, { progress, now: this.now() }), request);
    }
    progress('loading-interviews', `${request.interviewIds.length} selected`);
    const records = await this.gateways.interviews.findByIds(request.interviewIds);
    const owners = await loadVersionOwners(this.gateways.flows, { apiNames: [] });
    const found = new Set(records.map(({ id }) => shortSalesforceId(id)));
    const missing = request.interviewIds.filter((id) => !found.has(shortSalesforceId(id)));
    if (missing.length > 0) {
      throw flowDeleteInterviewsFailed(
        `No interview that your user can see has the ID ${missing.join(', ')}. Nothing was deleted.`
      );
    }
    return { interviews: describeInterviews(records, owners), skippedActive: 0, skippedRunning: 0 };
  }

  private async execute(
    plan: DeletionPlan,
    { dryRun }: FlowDeleteInterviewsRequest,
    progress: FlowProgressReporter
  ): Promise<DeletionOutcome> {
    const ids = plan.interviews.map(({ id }) => id);
    const detail = `${ids.length} Flow interviews`;
    if (ids.length === 0) {
      return { deleted: [], alreadyGone: [], failures: [] };
    }
    await withFlowProgressStage(progress, {
      stage: 'checking-permissions',
      detail,
      operation: async () => this.gateways.interviews.assertDeletable(),
    });
    if (dryRun) {
      return { deleted: [], alreadyGone: [], failures: [] };
    }
    const attempts = await withFlowProgressStage(progress, {
      stage: 'deleting-interviews',
      detail,
      operation: async () => this.gateways.interviews.deleteInterviews(ids),
    });
    progress('verifying-change', detail);
    return sortOutcome(attempts, await this.findRemaining(ids));
  }

  private async findRemaining(ids: string[]): Promise<Set<string>> {
    try {
      return new Set((await this.gateways.interviews.findByIds(ids)).map(({ id }) => id));
    } catch (error: unknown) {
      throw flowDeleteInterviewsFailed(
        `Salesforce was asked to delete ${ids.length} interviews, but the result could not be checked.`,
        error
      );
    }
  }
}
