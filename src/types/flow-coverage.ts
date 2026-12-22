/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { FlowConnectorSummary } from './flow-inspection.js';

export type FlowCoverageTestKind = 'apex' | 'flow';

export interface FlowCoverageTest {
  kind: FlowCoverageTestKind;
  name: string;
}

export interface FlowCoverageRecord extends FlowCoverageTest {
  id: string;
  versionId: string;
  stale: boolean;
}

export interface FlowCoverageGateway {
  findCoverage(versionIds: ReadonlyArray<string>): Promise<FlowCoverageRecord[]>;
  findCoveredElements(coverageIds: ReadonlyArray<string>): Promise<Array<{ versionId: string; element: string }>>;
}

export interface FlowCoverageEntry {
  flow: string;
  version: number | null;
  processType: string;
  tests: FlowCoverageTest[];
  staleTests: number;
  elements: number;
  coveredElements: number;
  /** Percentage of elements that current tests ran, rounded down to one decimal place. */
  coverage: number;
  belowMinimum: boolean;
  uncoveredElements: string[];
  /** Connectors that leave a tested element, or the start, for an element that no test reaches. */
  uncoveredPaths: FlowConnectorSummary[];
}

export interface FlowCoverageResult {
  targetOrg: string;
  minimumCoverage: number;
  flowsMeasured: number;
  flowsWithoutTests: number;
  flowsBelowMinimum: number;
  screenFlowsSkipped: string[];
  flows: FlowCoverageEntry[];
}
