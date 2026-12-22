/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { FlowComparisonChange } from './flow-analysis.js';
import type { FlowCheckKind, FlowCheckSeverity } from './flow-check.js';
import type { FlowRunModeChange, FlowRunModeState } from './flow-run-mode.js';
import type { FlowTriggerOrderGroup } from './flow-trigger-order.js';

export type FlowReportKind = 'added' | 'changed' | 'removed';

export interface FlowReportEntry {
  flow: string;
  kind: FlowReportKind;
  /** Path from the repository root. */
  file: string;
  /** Status the Flow has once deployed from this source. Null when the Flow was removed. */
  status: string | null;
  /** Changes to a Flow that existed before, without canvas positions or End elements. */
  changes: FlowComparisonChange[];
  /** Whether input or output variables changed, which can break the Flows that call this one. */
  interfaceChanged: boolean;
  runMode: FlowRunModeState | null;
  runModeChange?: FlowRunModeChange;
  /** Every Flow in the directory that calls this one, directly or through another Flow. */
  parents: string[];
}

export interface FlowReportFinding {
  flow: string;
  check: FlowCheckKind;
  code: string;
  severity: FlowCheckSeverity;
  message: string;
  element: string | null;
  line: number | null;
}

export interface FlowReportResult {
  base: string;
  /** Commit the branch started from, which the report compares with. */
  baseCommit: string;
  linted: boolean;
  flows: FlowReportEntry[];
  /** Groups of two or more Flows that an added or re-triggered Flow now belongs to. */
  triggerOrder: FlowTriggerOrderGroup[];
  findings: FlowReportFinding[];
  errors: number;
  warnings: number;
}
