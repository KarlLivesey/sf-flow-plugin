/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { flowRollbackFailed } from '../errors/flow-release-errors.js';
import type { FlowMetadataGateway } from '../types/flow-analysis.js';
import type { FlowRollbackEntry, FlowRollbackRequest, FlowRollbackResult } from '../types/flow-rollback.js';
import type { FlowSnapshotEntry, FlowSnapshotResult } from '../types/flow-snapshot.js';
import type { FlowSource } from '../types/flow-source.js';
import type { FlowActivationRequest, FlowActivationResult, FlowDefinitionGateway } from '../types/flow.js';
import { canonicalFlowComparisonPair } from '../utils/flow-comparison-canonical.js';
import { compareFlowMetadata } from '../utils/flow-metadata-diff.js';
import { noFlowProgress, type FlowProgressReporter } from '../utils/flow-progress.js';
import { qualifiedFlowName } from '../utils/flow-state.js';
import { FlowDefinitionService } from './flow-definition-service.js';
import { selectDocuments } from './flow-document-service.js';

export interface FlowRollbackSnapshot {
  manifest: FlowSnapshotResult;
  sources: FlowSource[];
}

const ACTIVE_STATUS = 'Active';

function entryName(entry: FlowSnapshotEntry): string {
  return qualifiedFlowName(entry.apiName, entry.namespace);
}

function assertSameOrg(manifest: FlowSnapshotResult, targetOrg: string): void {
  if (manifest.targetOrg !== targetOrg) {
    throw flowRollbackFailed(
      `The snapshot was taken from "${manifest.targetOrg}", not "${targetOrg}". Flow version numbers differ between orgs, so it cannot be used here.`
    );
  }
}

/** Only a version captured as active is evidence of what was running. */
function selectEntries(
  manifest: FlowSnapshotResult,
  apiNames: string[]
): { entries: FlowSnapshotEntry[]; skipped: string[] } {
  const selected = selectDocuments(manifest.flows, { apiNames });
  const entries = selected.filter((entry) => entry.status === ACTIVE_STATUS);
  const skipped = selected.filter((entry) => entry.status !== ACTIVE_STATUS).map(entryName);
  if (entries.length === 0 || (apiNames.length > 0 && skipped.length > 0)) {
    throw flowRollbackFailed(
      `The snapshot does not record an active version for ${
        skipped.length === 0 ? 'any Flow' : skipped.join(', ')
      }. Take snapshots with "--flow-version active" to use them for rollback.`
    );
  }
  return { entries, skipped };
}

function resultEntry(result: FlowActivationResult): FlowRollbackEntry {
  return {
    flow: qualifiedFlowName(result.apiName, result.namespace),
    previousActiveVersion: result.previousActiveVersion,
    activeVersion: result.activeVersion,
    changed: result.changed,
  };
}

function partialFailure(failed: FlowActivationResult, flows: ReadonlyArray<FlowRollbackEntry>, error: unknown): Error {
  const changed = flows.filter((flow) => flow.changed).map((flow) => `${flow.flow} v${flow.activeVersion}`);
  const reason = error instanceof Error ? ` ${error.message}` : '';
  return flowRollbackFailed(
    `Could not roll back Flow "${qualifiedFlowName(failed.apiName, failed.namespace)}".${reason} Already rolled back: ${
      changed.length === 0 ? 'none' : changed.join(', ')
    }.`,
    error
  );
}

interface PlannedRollback {
  request: FlowActivationRequest;
  result: FlowActivationResult;
}

export class FlowRollbackService {
  private readonly definitions: FlowDefinitionService;

  public constructor(private readonly gateway: FlowDefinitionGateway & FlowMetadataGateway) {
    this.definitions = new FlowDefinitionService(gateway);
  }

  /** Check every selected Flow before changing any of them, then reactivate one Flow at a time. */
  public async rollback(
    snapshot: FlowRollbackSnapshot,
    request: FlowRollbackRequest,
    progress: FlowProgressReporter = noFlowProgress
  ): Promise<FlowRollbackResult> {
    assertSameOrg(snapshot.manifest, request.targetOrg);
    const { entries, skipped } = selectEntries(snapshot.manifest, request.apiNames);
    if (request.expectedActiveVersion !== undefined && entries.length !== 1) {
      throw flowRollbackFailed('An expected active version applies to one Flow. Select a single Flow to use it.');
    }
    const planned: PlannedRollback[] = [];
    for (const entry of entries) {
      // Sequential checks keep progress readable and stop at the first Flow that cannot be rolled back.
      // eslint-disable-next-line no-await-in-loop
      planned.push(await this.plan(snapshot, { entry, request }, progress));
    }
    const flows = request.dryRun
      ? planned.map(({ result }) => resultEntry(result))
      : await this.apply(planned, progress);
    return {
      targetOrg: request.targetOrg,
      snapshotCreatedAt: snapshot.manifest.createdAt,
      dryRun: request.dryRun,
      changed: flows.some((flow) => flow.changed),
      flows,
      skipped,
    };
  }

  private async plan(
    snapshot: FlowRollbackSnapshot,
    { entry, request }: { entry: FlowSnapshotEntry; request: FlowRollbackRequest },
    progress: FlowProgressReporter
  ): Promise<PlannedRollback> {
    const activation: FlowActivationRequest = {
      apiName: entry.apiName,
      namespace: entry.namespace,
      targetOrg: request.targetOrg,
      requestedVersion: entry.version,
      dryRun: true,
      ...(request.expectedActiveVersion === undefined ? {} : { expectedActiveVersion: request.expectedActiveVersion }),
    };
    const result = await this.definitions.activate(activation, progress);
    await this.assertUnchanged(snapshot, { entry, definitionId: result.definitionId }, progress);
    return { request: activation, result };
  }

  /** An inactive version can be edited in place, so the number alone does not prove it is what used to run. */
  private async assertUnchanged(
    snapshot: FlowRollbackSnapshot,
    { entry, definitionId }: { entry: FlowSnapshotEntry; definitionId: string },
    progress: FlowProgressReporter
  ): Promise<void> {
    const label = `Version ${entry.version} of Flow "${entryName(entry)}"`;
    progress('checking-snapshot', `${entryName(entry)} v${entry.version}`);
    const differences = await this.countDifferences(snapshot, entry, definitionId);
    if (differences === null) {
      throw flowRollbackFailed(`${label} could not be checked against the snapshot.`);
    }
    if (differences > 0) {
      throw flowRollbackFailed(
        `${label} has been edited since the snapshot (${differences} differences), so it is no longer the version that was active.`
      );
    }
  }

  private async countDifferences(
    snapshot: FlowRollbackSnapshot,
    entry: FlowSnapshotEntry,
    definitionId: string
  ): Promise<number | null> {
    const source = snapshot.sources.find(
      (item) => item.apiName === entry.apiName && item.namespace === entry.namespace
    );
    const versions = await this.gateway.findVersions(definitionId);
    const version = versions.find((item) => item.versionNumber === entry.version);
    if (source === undefined || version === undefined) {
      return null;
    }
    const pair = await canonicalFlowComparisonPair(source.metadata, await this.gateway.getVersionMetadata(version.id));
    return compareFlowMetadata(pair.from, pair.to, { ignoreEndElements: true }).length;
  }

  private async apply(
    planned: ReadonlyArray<PlannedRollback>,
    progress: FlowProgressReporter
  ): Promise<FlowRollbackEntry[]> {
    const flows: FlowRollbackEntry[] = [];
    for (const { request, result } of planned) {
      const expected = result.previousActiveVersion;
      try {
        // One Flow at a time, so a failure leaves an exact record of what has changed.
        // eslint-disable-next-line no-await-in-loop
        const applied = await this.definitions.activate(
          { ...request, dryRun: false, ...(expected === null ? {} : { expectedActiveVersion: expected }) },
          progress
        );
        flows.push(resultEntry(applied));
      } catch (error: unknown) {
        throw partialFailure(result, flows, error);
      }
    }
    return flows;
  }
}
