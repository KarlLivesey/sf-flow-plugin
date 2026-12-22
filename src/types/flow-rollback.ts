/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
export interface FlowRollbackRequest {
  apiNames: string[];
  targetOrg: string;
  expectedActiveVersion?: number;
  /** Also deactivate Flows that are active now but were not when the snapshot was taken. */
  deactivateNew?: boolean;
  dryRun: boolean;
}

export interface FlowRollbackEntry {
  flow: string;
  previousActiveVersion: number | null;
  /** Null for a Flow deactivated because it was not active when the snapshot was taken. */
  activeVersion: number | null;
  changed: boolean;
}

export interface FlowRollbackResult {
  targetOrg: string;
  snapshotCreatedAt: string;
  dryRun: boolean;
  changed: boolean;
  flows: FlowRollbackEntry[];
  /** Captured Flows left alone because their captured version was not active. */
  skipped: string[];
}
