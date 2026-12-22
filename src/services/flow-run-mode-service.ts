/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { FlowDocument } from '../types/flow-document.js';
import type { FlowRunContext, FlowRunModeEntry, FlowRunModeResult } from '../types/flow-run-mode.js';
import { DEFAULT_RUN_MODE, flowRunMode, flowTriggerType } from '../utils/flow-run-mode.js';

function runModeEntry({ metadata, description }: FlowDocument): FlowRunModeEntry {
  return {
    flow: description.qualifiedName,
    version: description.versionNumber,
    status: description.status,
    processType: description.processType,
    triggerType: flowTriggerType(metadata),
    ...flowRunMode(metadata),
  };
}

/** Report the stored run mode and the context it implies, without inferring who launches each Flow. */
export function inspectFlowRunModes(
  documents: ReadonlyArray<FlowDocument>,
  { contexts, explicitOnly }: { contexts: FlowRunContext[]; explicitOnly: boolean }
): FlowRunModeResult {
  return {
    flowsScanned: documents.length,
    contexts,
    explicitOnly,
    flows: documents
      .map(runModeEntry)
      .filter((entry) => contexts.includes(entry.context) && !(explicitOnly && entry.runInMode === DEFAULT_RUN_MODE)),
  };
}
