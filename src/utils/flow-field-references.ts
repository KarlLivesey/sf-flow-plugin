/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { JsonObject, JsonValue } from '../types/flow-analysis.js';
import type { FlowMetadataLocation } from '../types/flow-document.js';
import type { FlowImpactCertainty } from '../types/flow-impact.js';
import { jsonObject } from './flow-metadata-locations.js';

export interface FlowFieldTarget {
  object: string;
  field: string;
}

/** Keys that store a bare field name belonging to their element's object. */
const FIELD_NAME_KEYS = new Set([
  'displayField',
  'field',
  'outputFieldApiName',
  'picklistField',
  'queriedFields',
  'recordField',
  'sortField',
  'valueField',
]);

const GLOBAL_OBJECTS: ReadonlyArray<readonly [string, string]> = [
  ['$organization', 'organization'],
  ['$profile', 'profile'],
  ['$user', 'user'],
  ['$userrole', 'userrole'],
];

const REFERENCE_PATTERN = /[$A-Za-z_][\w$]*(?:\.[A-Za-z_]\w*)+/gu;
const MERGE_FIELD_PATTERN = /\{!([^{}]+)\}/gu;

type ObjectIndex = ReadonlyMap<string, string>;

function lower(value: JsonValue | undefined): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value.toLowerCase() : undefined;
}

function namedResources(metadata: JsonObject): JsonObject[] {
  return Object.values(metadata).flatMap((value) => (Array.isArray(value) ? value.filter(jsonObject) : []));
}

function ownObject(resource: JsonObject): string | undefined {
  return [resource.object, resource.objectType, resource.picklistObject, resource.outputSObjectType]
    .map(lower)
    .find((name) => name !== undefined);
}

/** The record or collection an element works on when it does not name an object itself. */
function sourceReference(resource: JsonObject): string | undefined {
  return lower(resource.collectionReference) ?? lower(resource.inputReference);
}

/** Record a resource's object once it is known, and report whether it was. */
function indexResource(resource: JsonObject, index: Map<string, string>): boolean {
  const name = lower(resource.name);
  const object = ownObject(resource) ?? index.get(sourceReference(resource) ?? '');
  if (name === undefined || object === undefined) {
    return false;
  }
  index.set(name, object);
  return true;
}

/** Map lower-case resource names to object names, following loops and collection steps to their source. */
function objectIndex(metadata: JsonObject): ObjectIndex {
  const index = new Map<string, string>(GLOBAL_OBJECTS);
  const triggerObject = jsonObject(metadata.start) ? lower(metadata.start.object) : undefined;
  if (triggerObject !== undefined) {
    ['start', '$record', '$record__prior'].forEach((name) => index.set(name, triggerObject));
  }
  let pending = namedResources(metadata);
  let previous: number;
  do {
    previous = pending.length;
    pending = pending.filter((resource) => !indexResource(resource, index));
  } while (pending.length < previous);
  return index;
}

function objectCertainty(object: string | undefined, target: FlowFieldTarget): FlowImpactCertainty | undefined {
  if (object === undefined) {
    return 'possible';
  }
  return object === target.object ? 'confirmed' : undefined;
}

/** Relationship steps such as $Record.Owner.Name cannot be typed without a schema, so they stay possible. */
function referenceCertainty(
  reference: string,
  target: FlowFieldTarget,
  index: ObjectIndex
): FlowImpactCertainty | undefined {
  const [root = '', ...segments] = reference.toLowerCase().split('.');
  if (segments[0] === target.field) {
    return objectCertainty(index.get(root), target);
  }
  return segments.includes(target.field) ? 'possible' : undefined;
}

function storedReferences({ key, value }: FlowMetadataLocation): string[] {
  if (/references?$/iu.test(key)) {
    return [value];
  }
  const texts = /expression|formula/iu.test(key)
    ? [value]
    : [...value.matchAll(MERGE_FIELD_PATTERN)].map((match) => match[1] ?? '');
  return texts.flatMap((item) => item.match(REFERENCE_PATTERN) ?? []);
}

/** Return a matcher that reports whether a metadata value refers to the field, and how certain that is. */
export function flowFieldMatcher(
  metadata: JsonObject,
  { object, field }: FlowFieldTarget
): (location: FlowMetadataLocation) => FlowImpactCertainty | undefined {
  const index = objectIndex(metadata);
  const target = { object: object.toLowerCase(), field: field.toLowerCase() };
  return (location) => {
    if (FIELD_NAME_KEYS.has(location.key) && !location.value.includes('.')) {
      return location.value.toLowerCase() === target.field
        ? objectCertainty(index.get(location.element?.toLowerCase() ?? ''), target)
        : undefined;
    }
    const certainties = storedReferences(location).map((reference) => referenceCertainty(reference, target, index));
    return certainties.includes('confirmed') ? 'confirmed' : certainties.find((certainty) => certainty !== undefined);
  };
}
