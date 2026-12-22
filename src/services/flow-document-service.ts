/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { flowInspectionFailed } from '../errors/flow-errors.js';
import type { FlowComparisonVersionSelector, FlowMetadataGateway } from '../types/flow-analysis.js';
import type { FlowDefinition, FlowDefinitionGateway, FlowVersion } from '../types/flow.js';
import type { FlowDocument } from '../types/flow-document.js';
import { analyseFlowMetadata } from '../utils/flow-metadata-analysis.js';
import { boundedMap } from '../utils/bounded-map.js';
import { qualifiedFlowName } from '../utils/flow-state.js';
import { validateFlowApiName, validateNamespace } from '../utils/flow-name-validation.js';
import { noFlowProgress, type FlowProgressReporter } from '../utils/flow-progress.js';

export interface DocumentSelection {
  /** Leave out unnamed Flows without an active version instead of failing. */
  skipInactive?: boolean;
  allowMissing?: boolean;
  exactNames?: boolean;
  apiNames: string[];
  namespace?: string | undefined;
  version: FlowComparisonVersionSelector;
  targetOrg: string;
}

function validateSelectionName(name: string): void {
  const separator = name.indexOf('__');
  if (separator >= 0) {
    validateNamespace(name.slice(0, separator));
    validateFlowApiName(name.slice(separator + 2));
  } else {
    validateFlowApiName(name);
  }
}

export function selectDocuments<T extends { apiName: string; namespace: string | null }>(
  definitions: ReadonlyArray<T>,
  selection: Pick<DocumentSelection, 'apiNames' | 'namespace' | 'allowMissing' | 'exactNames'>
): T[] {
  selection.apiNames.forEach((name) => {
    validateSelectionName(name);
  });
  if (selection.namespace !== undefined) {
    validateNamespace(selection.namespace);
  }
  const scoped = definitions.filter(
    (item) => selection.namespace === undefined || item.namespace === selection.namespace
  );
  selection.apiNames.forEach((name) => {
    const matches = scoped.filter((item) => matchesName(item, name, selection.exactNames));
    if (matches.length > 1 || (matches.length === 0 && selection.allowMissing !== true)) {
      throw flowInspectionFailed(
        'Flow "' + name + '" is missing or ambiguous; specify its qualified name or namespace.'
      );
    }
  });
  return scoped
    .filter(
      (item) =>
        selection.apiNames.length === 0 ||
        selection.apiNames.some((name) => matchesName(item, name, selection.exactNames))
    )
    .sort((left, right) =>
      qualifiedFlowName(left.apiName, left.namespace).localeCompare(qualifiedFlowName(right.apiName, right.namespace))
    );
}

function matchesName(item: { apiName: string; namespace: string | null }, name: string, exact = false): boolean {
  return qualifiedFlowName(item.apiName, item.namespace) === name || (!exact && item.apiName === name);
}

function selectedVersion(
  definition: FlowDefinition,
  versions: ReadonlyArray<FlowVersion>,
  selector: FlowComparisonVersionSelector
): FlowVersion {
  const id = selector === 'active' ? definition.activeVersionId : definition.latestVersionId;
  const version = versions.find(
    (item) =>
      item.definitionId === definition.id &&
      (typeof selector === 'number' ? item.versionNumber === selector : item.id === id)
  );
  if (version === undefined) {
    throw flowInspectionFailed(
      'Flow "' +
        qualifiedFlowName(definition.apiName, definition.namespace) +
        '" has no ' +
        String(selector) +
        ' version.'
    );
  }
  return version;
}

export interface SelectedFlowVersion {
  definition: FlowDefinition;
  version: FlowVersion;
}

function omitsInactive(definition: FlowDefinition, request: DocumentSelection): boolean {
  return (
    request.skipInactive === true &&
    request.version === 'active' &&
    request.apiNames.length === 0 &&
    definition.activeVersionId === null
  );
}

export interface SelectedOrgVersions {
  versions: SelectedFlowVersion[];
  /** Qualified names of the Flows that skipInactive left out. */
  inactiveFlows: string[];
}

/** Bulk inventory reads that fail when a selected Flow lacks the requested version. */
export async function selectOrgVersions(
  gateway: FlowDefinitionGateway,
  request: DocumentSelection,
  progress: FlowProgressReporter = noFlowProgress
): Promise<SelectedOrgVersions> {
  progress('loading-flows', 'Flow definitions for metadata inspection');
  const definitions = selectDocuments(await gateway.findAllDefinitions(), request);
  const versions = await gateway.findAllVersions();
  return {
    versions: definitions
      .filter((definition) => !omitsInactive(definition, request))
      .map((definition) => ({ definition, version: selectedVersion(definition, versions, request.version) })),
    inactiveFlows: definitions
      .filter((definition) => omitsInactive(definition, request))
      .map((definition) => qualifiedFlowName(definition.apiName, definition.namespace)),
  };
}

export async function loadVersionDocuments(
  gateway: FlowMetadataGateway,
  selected: { versions: ReadonlyArray<SelectedFlowVersion>; targetOrg: string },
  progress: FlowProgressReporter = noFlowProgress
): Promise<FlowDocument[]> {
  return boundedMap(selected.versions, 4, async ({ definition, version }) => {
    progress(
      'loading-metadata',
      qualifiedFlowName(definition.apiName, definition.namespace) + ' v' + String(version.versionNumber)
    );
    const metadata = await gateway.getVersionMetadata(version.id);
    return {
      metadata,
      description: analyseFlowMetadata({ definition, version, metadata, depth: 0 }),
      sourceFile: null,
      targetOrg: selected.targetOrg,
    };
  });
}

/** Bulk inventory reads, bounded metadata downloads, and no silent omission of selected versions. */
export async function loadOrgDocuments(
  gateway: FlowDefinitionGateway & FlowMetadataGateway,
  request: DocumentSelection,
  progress: FlowProgressReporter = noFlowProgress
): Promise<FlowDocument[]> {
  const { versions } = await selectOrgVersions(gateway, request, progress);
  return loadVersionDocuments(gateway, { versions, targetOrg: request.targetOrg }, progress);
}
