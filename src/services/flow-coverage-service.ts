/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { FlowMetadataGateway } from '../types/flow-analysis.js';
import type {
  FlowCoverageEntry,
  FlowCoverageGateway,
  FlowCoverageRecord,
  FlowCoverageResult,
} from '../types/flow-coverage.js';
import type { FlowDefinitionGateway } from '../types/flow.js';
import type { FlowDescription } from '../types/flow-inspection.js';
import { FLOW_END_ELEMENT_TYPE } from '../utils/flow-metadata-analysis.js';
import { noFlowProgress, type FlowProgressReporter } from '../utils/flow-progress.js';
import { qualifiedFlowName } from '../utils/flow-state.js';
import { loadVersionDocuments, selectOrgVersions, type SelectedFlowVersion } from './flow-document-service.js';

/** Neither Apex tests nor Flow tests can run a screen Flow. */
const SCREEN_FLOW_PROCESS_TYPE = 'Flow';
const UNMEASURED_ELEMENT_TYPES = new Set(['Start', FLOW_END_ELEMENT_TYPE]);

export interface FlowCoverageRequest {
  apiNames: string[];
  namespace?: string | undefined;
  targetOrg: string;
  minimumCoverage: number;
}

interface MeasuredCoverage {
  records: ReadonlyArray<FlowCoverageRecord>;
  /** Names of covered elements, in any letter case. */
  elements: ReadonlySet<string>;
}

function coverageRatio(covered: number, total: number, tests: number): number {
  return total === 0 ? Number(tests > 0) : covered / total;
}

/** Salesforce lower-cases element names in Apex coverage but not in Flow test coverage. */
function uncoveredNames(names: ReadonlyArray<string>, covered: ReadonlySet<string>): Set<string> {
  const coveredKeys = new Set([...covered].map((name) => name.toLowerCase()));
  return new Set(names.filter((name) => !coveredKeys.has(name.toLowerCase())));
}

export function measureFlowCoverage(
  description: FlowDescription,
  { records, elements }: MeasuredCoverage,
  minimumCoverage: number
): FlowCoverageEntry {
  const measurable = description.elements
    .filter((element) => !UNMEASURED_ELEMENT_TYPES.has(element.type))
    .map((element) => element.name);
  const uncovered = uncoveredNames(measurable, elements);
  const current = records.filter((record) => !record.stale);
  const covered = measurable.length - uncovered.size;
  const ratio = coverageRatio(covered, measurable.length, current.length);
  return {
    flow: description.qualifiedName,
    version: description.versionNumber,
    processType: description.processType,
    tests: current.map(({ kind, name }) => ({ kind, name })),
    staleTests: records.length - current.length,
    elements: measurable.length,
    coveredElements: covered,
    coverage: Math.floor(ratio * 1000) / 10,
    belowMinimum: ratio * 100 < minimumCoverage,
    uncoveredElements: [...uncovered],
    uncoveredPaths: description.connectors.filter(
      (connector) => uncovered.has(connector.target) && !uncovered.has(connector.source)
    ),
  };
}

async function loadCoverage(
  gateway: FlowCoverageGateway,
  versions: ReadonlyArray<SelectedFlowVersion>
): Promise<(versionId: string | null) => MeasuredCoverage> {
  const records = await gateway.findCoverage(versions.map(({ version }) => version.id));
  const covered = await gateway.findCoveredElements(
    records.filter((record) => !record.stale).map((record) => record.id)
  );
  const elements = new Map<string, Set<string>>();
  for (const { versionId, element } of covered) {
    elements.set(versionId, (elements.get(versionId) ?? new Set()).add(element));
  }
  return (versionId) => ({
    records: records.filter((record) => record.versionId === versionId),
    elements: elements.get(versionId ?? '') ?? new Set(),
  });
}

function partitionScreenFlows(selected: ReadonlyArray<SelectedFlowVersion>): {
  versions: SelectedFlowVersion[];
  screenFlowsSkipped: string[];
} {
  const isScreenFlow = ({ version }: SelectedFlowVersion): boolean => version.processType === SCREEN_FLOW_PROCESS_TYPE;
  return {
    versions: selected.filter((item) => !isScreenFlow(item)),
    screenFlowsSkipped: selected
      .filter(isScreenFlow)
      .map(({ definition }) => qualifiedFlowName(definition.apiName, definition.namespace)),
  };
}

export class FlowCoverageService {
  public constructor(
    private readonly gateway: FlowDefinitionGateway & FlowMetadataGateway,
    private readonly coverageGateway: FlowCoverageGateway
  ) {}

  /** Measure recorded results for active versions. This never runs a test. */
  public async measure(
    request: FlowCoverageRequest,
    progress: FlowProgressReporter = noFlowProgress
  ): Promise<FlowCoverageResult> {
    const { apiNames, namespace, targetOrg, minimumCoverage } = request;
    const selection = { apiNames, namespace, targetOrg, version: 'active' as const, skipInactive: true };
    const { versions } = await selectOrgVersions(this.gateway, selection, progress);
    const selected = partitionScreenFlows(versions);
    progress('loading-coverage', `${selected.versions.length} active Flow versions`);
    const coverageFor = await loadCoverage(this.coverageGateway, selected.versions);
    const documents = await loadVersionDocuments(this.gateway, { versions: selected.versions, targetOrg }, progress);
    const flows = documents.map(({ description }) =>
      measureFlowCoverage(description, coverageFor(description.versionId), minimumCoverage)
    );
    return {
      targetOrg,
      minimumCoverage,
      flowsMeasured: flows.length,
      flowsWithoutTests: flows.filter((flow) => flow.tests.length === 0).length,
      flowsBelowMinimum: flows.filter((flow) => flow.belowMinimum).length,
      screenFlowsSkipped: selected.screenFlowsSkipped,
      flows,
    };
  }
}
