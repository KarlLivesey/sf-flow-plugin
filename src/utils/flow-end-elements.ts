/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { JsonObject, JsonValue } from '../types/flow-analysis.js';
import { jsonObject } from './flow-metadata-locations.js';

function endNames(metadata: JsonObject): Set<string> {
  const ends = Array.isArray(metadata.ends) ? metadata.ends : [];
  return new Set(ends.flatMap((end) => (jsonObject(end) && typeof end.name === 'string' ? [end.name] : [])));
}

function connectsToEnd(value: JsonValue, names: ReadonlySet<string>): boolean {
  return jsonObject(value) && typeof value.targetReference === 'string' && names.has(value.targetReference);
}

function withoutConnectors(value: JsonValue, names: ReadonlySet<string>): JsonValue {
  if (Array.isArray(value)) {
    return value.filter((item) => !connectsToEnd(item, names)).map((item) => withoutConnectors(item, names));
  }
  if (!jsonObject(value)) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value)
      // The Tooling API returns null for a path without a connector, which is what a path to End used to be.
      .filter(([key, child]) => !(/connector$/iu.test(key) && (child === null || connectsToEnd(child, names))))
      .map(([key, child]) => [key, withoutConnectors(child, names)])
  );
}

/** Remove End elements and the connectors that lead to them, giving the shape saved before API 68.0. */
export function withoutEndMetadata(metadata: JsonObject): JsonObject {
  const remaining = withoutConnectors(metadata, endNames(metadata)) as JsonObject;
  delete remaining.ends;
  return remaining;
}
