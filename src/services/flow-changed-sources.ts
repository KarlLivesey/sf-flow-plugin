/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { flowSourceInvalid } from '../errors/flow-errors.js';
import { calledFlowName } from '../utils/flow-callers.js';
import type { FlowSource } from '../types/flow-source.js';
import { qualifiedFlowName } from '../utils/flow-state.js';
import { changedFlowFiles, resolveGitCommit } from './flow-git-changes.js';
import type { FlowSourceDirectory } from './flow-source-directory-service.js';

function addCallers(sources: FlowSource[], selectedNames: Set<string>): void {
  let changed = true;
  while (changed) {
    changed = false;
    for (const source of sources) {
      const name = qualifiedFlowName(source.apiName, source.namespace);
      const affected = source.description.subflows.some(({ flowName }) =>
        selectedNames.has(calledFlowName(flowName, source.namespace))
      );
      if (affected && !selectedNames.has(name)) {
        selectedNames.add(name);
        changed = true;
      }
    }
  }
}

/** Select tracked changes against a verified Git commit, retaining deleted names for caller impact. */
export async function changedFlowSources(
  directory: FlowSourceDirectory,
  selection: { changedSince?: string; includeCallers?: boolean }
): Promise<FlowSource[]> {
  if (selection.changedSince === undefined) {
    return directory.sources;
  }
  try {
    return await selectChanged(directory, selection);
  } catch (error: unknown) {
    throw flowSourceInvalid('Could not resolve --changed-since in the source directory Git repository.', error);
  }
}

async function selectChanged(
  directory: FlowSourceDirectory,
  selection: { changedSince?: string; includeCallers?: boolean }
): Promise<FlowSource[]> {
  const revision = await resolveGitCommit(directory.directory, selection.changedSince ?? '');
  const { files } = await changedFlowFiles(directory.directory, revision);
  const names = new Set(files.map((file) => file.name));
  if (selection.includeCallers === true) {
    addCallers(directory.sources, names);
  }
  return directory.sources.filter((source) => names.has(qualifiedFlowName(source.apiName, source.namespace)));
}
