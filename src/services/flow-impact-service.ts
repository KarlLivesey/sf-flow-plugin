/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { FlowDocument, FlowMetadataLocation } from '../types/flow-document.js';
import type {
  FlowImpactCertainty,
  FlowImpactEntry,
  FlowImpactReference,
  FlowImpactResult,
  FlowImpactTarget,
} from '../types/flow-impact.js';
import { calledFlows, flowCallerPaths } from '../utils/flow-callers.js';
import { flowFieldMatcher } from '../utils/flow-field-references.js';
import { metadataLocations } from '../utils/flow-metadata-locations.js';

const APEX_CLASS_KEYS = new Set(['apexClass', 'dataTypeValue', 'typeValue']);

type LocationMatcher = (location: FlowMetadataLocation) => FlowImpactCertainty | undefined;

/** Salesforce stores a packaged class as ns__Class or ns.Class depending on the metadata field. */
function classKey(name: string): string {
  return name.toLowerCase().replace('.', '__');
}

function apexMatcher({ description }: FlowDocument, className: string): LocationMatcher {
  const target = classKey(className);
  const actions = new Set(description.apexActions.map((action) => action.name));
  return ({ key, element, value }) =>
    (APEX_CLASS_KEYS.has(key) || (key === 'actionName' && element !== null && actions.has(element))) &&
    classKey(value) === target
      ? 'confirmed'
      : undefined;
}

function references(document: FlowDocument, target: FlowImpactTarget): FlowImpactReference[] {
  const match =
    target.kind === 'field' ? flowFieldMatcher(document.metadata, target) : apexMatcher(document, target.className);
  return metadataLocations(document.metadata).flatMap((location) => {
    const certainty = match(location);
    return certainty === undefined ? [] : [{ ...location, certainty }];
  });
}

function directEntry(document: FlowDocument, target: FlowImpactTarget): FlowImpactEntry | null {
  const found = references(document, target);
  const { qualifiedName, versionNumber, status } = document.description;
  return found.length === 0
    ? null
    : {
        flow: qualifiedName,
        version: versionNumber,
        status,
        relation: 'direct',
        certainty: found.some((reference) => reference.certainty === 'confirmed') ? 'confirmed' : 'possible',
        path: [qualifiedName],
        references: found,
      };
}

interface ParentPath {
  certainty: FlowImpactCertainty;
  path: string[];
}

/** A caller of a confirmed Flow is reported as confirmed, even when a possible one is nearer. */
function parentPaths(
  documents: ReadonlyArray<FlowDocument>,
  direct: ReadonlyArray<FlowImpactEntry>
): ReadonlyMap<string, ParentPath> {
  const calls = documents.map(({ metadata, description }) => ({
    name: description.qualifiedName,
    calls: calledFlows(metadata, description.namespace),
  }));
  const pathsFor = (certainty: FlowImpactCertainty): Array<[string, ParentPath]> => {
    const targets = direct.filter((entry) => entry.certainty === certainty).map((entry) => entry.flow);
    return [...flowCallerPaths(calls, targets)].map(([flow, path]) => [flow, { certainty, path }]);
  };
  return new Map([...pathsFor('possible'), ...pathsFor('confirmed')]);
}

function parentEntries(
  documents: ReadonlyArray<FlowDocument>,
  direct: ReadonlyArray<FlowImpactEntry>
): FlowImpactEntry[] {
  const paths = parentPaths(documents, direct);
  const directFlows = new Set(direct.map((entry) => entry.flow));
  return documents.flatMap(({ description: { qualifiedName, versionNumber, status } }) => {
    const parent = directFlows.has(qualifiedName) ? undefined : paths.get(qualifiedName);
    return parent === undefined
      ? []
      : [
          {
            flow: qualifiedName,
            version: versionNumber,
            status,
            relation: 'parent' as const,
            ...parent,
            references: [],
          },
        ];
  });
}

/** List Flows whose stored metadata refers to a component, then every Flow that calls one of them. */
export function inspectFlowImpact(documents: ReadonlyArray<FlowDocument>, target: FlowImpactTarget): FlowImpactResult {
  const direct = documents.flatMap((document) => directEntry(document, target) ?? []);
  const parents = parentEntries(documents, direct);
  return {
    component: target.kind === 'field' ? `${target.object}.${target.field}` : target.className,
    kind: target.kind,
    flowsScanned: documents.length,
    direct: direct.length,
    parents: parents.length,
    flows: [...direct, ...parents],
  };
}
