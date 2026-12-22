/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { FlowVersionNumber } from './flow.js';

export type FlowInterviewStatus = 'Paused' | 'VersionPaused' | 'Error' | 'Running' | 'Completed';

/** One saved run of a Flow, as Salesforce stores it. */
export interface FlowInterviewRecord {
  id: string;
  /** ID of the Flow version the interview runs on. Salesforce can store the 15-character form. */
  versionId: string | null;
  status: string;
  label: string | null;
  currentElement: string | null;
  pauseReason: string | null;
  owner: string | null;
  createdDate: string;
  lastModifiedDate: string;
}

export interface FlowInterviewDeletion {
  id: string;
  /** Why Salesforce did not delete the interview, or null when it did. */
  error: string | null;
}

export interface FlowInterviewGateway {
  findAll(): Promise<FlowInterviewRecord[]>;
  findByVersions(versionIds: ReadonlyArray<string>): Promise<FlowInterviewRecord[]>;
  findByIds(ids: ReadonlyArray<string>): Promise<FlowInterviewRecord[]>;
  assertDeletable(): Promise<void>;
  deleteInterviews(ids: ReadonlyArray<string>): Promise<FlowInterviewDeletion[]>;
}

export interface FlowInterviewEntry extends Omit<FlowInterviewRecord, 'versionId'> {
  /** Qualified Flow name, or null when the interview's Flow version could not be read. */
  flow: string | null;
  versionNumber: FlowVersionNumber | null;
  versionStatus: string | null;
  /** Whether the interview runs on the version that is active now. */
  active: boolean;
}

export interface FlowInterviewVersion {
  flow: string | null;
  versionNumber: FlowVersionNumber | null;
  versionStatus: string | null;
  active: boolean;
  interviews: number;
  paused: number;
  failed: number;
  /** When the interview that has waited longest last changed. */
  oldestDate: string;
}

export interface FlowInterviewSelection {
  apiNames: string[];
  namespace?: string | undefined;
  flowVersions: FlowVersionNumber[];
  statuses: FlowInterviewStatus[];
  olderThanDays?: number | undefined;
}

export interface FlowInterviewsRequest extends FlowInterviewSelection {
  targetOrg: string;
}

export interface FlowInterviewsResult {
  targetOrg: string;
  total: number;
  versions: FlowInterviewVersion[];
  interviews: FlowInterviewEntry[];
}

export interface FlowDeleteInterviewsRequest extends FlowInterviewsRequest {
  /** Exact interviews to delete, instead of selecting them by Flow. */
  interviewIds: string[];
  dryRun: boolean;
}

export interface FlowDeleteInterviewsResult {
  targetOrg: string;
  plannedDeletions: FlowInterviewEntry[];
  deleted: string[];
  /** Interviews that finished or were deleted by someone else first. */
  alreadyGone: string[];
  failures: Array<{ id: string; error: string }>;
  /** Interviews left alone because they run on the active version, which was not named. */
  skippedActive: number;
  /** Interviews left alone because they are running now. */
  skippedRunning: number;
  changed: boolean;
  dryRun: boolean;
}

/** A Flow version that Salesforce will not delete while its interviews remain. */
export interface FlowInterviewBlocker {
  versionNumber: FlowVersionNumber;
  interviews: number;
}
