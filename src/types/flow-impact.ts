/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { FlowMetadataLocation } from './flow-document.js';

export type FlowImpactTarget = { kind: 'field'; object: string; field: string } | { kind: 'apex'; className: string };

export type FlowImpactCertainty = 'confirmed' | 'possible';

export interface FlowImpactReference extends FlowMetadataLocation {
  certainty: FlowImpactCertainty;
}

export interface FlowImpactEntry {
  flow: string;
  version: number | null;
  status: string;
  relation: 'direct' | 'parent';
  certainty: FlowImpactCertainty;
  /** Qualified Flow names from this Flow down to the one that holds the reference. */
  path: string[];
  references: FlowImpactReference[];
}

export interface FlowImpactResult {
  component: string;
  kind: FlowImpactTarget['kind'];
  flowsScanned: number;
  direct: number;
  parents: number;
  flows: FlowImpactEntry[];
}
