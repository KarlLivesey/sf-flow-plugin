/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { expect } from 'chai';

import type { JsonObject } from '../../src/types/flow-analysis.js';
import type { FlowDescription } from '../../src/types/flow-inspection.js';
import { analyseFlowLintMetadata } from '../../src/utils/flow-lint-analysis.js';
import { analyseFlowMetadata } from '../../src/utils/flow-metadata-analysis.js';
import { compareFlowMetadata } from '../../src/utils/flow-metadata-diff.js';
import { analyseFlowMetrics } from '../../src/utils/flow-metrics-analysis.js';
import { normaliseFlowSourceMetadata } from '../../src/utils/flow-source-normalizer.js';
import { flowDefinition, flowVersion } from '../helpers/fake-flow-gateway.js';

const definition = flowDefinition({
  id: '300000000000001',
  apiName: 'End_Flow',
  activeVersionId: '301000000000001',
  latestVersionId: '301000000000001',
});
const version = flowVersion(definition.id, 1, 'Active');

function metadata(withEnd: boolean): JsonObject {
  const connector = withEnd ? { connector: { targetReference: 'END_ELEMENT_1' } } : {};
  return {
    start: { connector: { targetReference: 'Choose_Path' } },
    decisions: [
      {
        name: 'Choose_Path',
        rules: [{ name: 'First', connector: { targetReference: 'Set_First' } }],
        defaultConnector: { targetReference: 'Set_Other' },
      },
    ],
    assignments: [
      { name: 'Set_First', ...connector },
      { name: 'Set_Other', ...connector },
    ],
    ...(withEnd ? { ends: [{ name: 'END_ELEMENT_1', locationX: 0, locationY: 0 }] } : {}),
  };
}

function describeFlow(source: JsonObject): FlowDescription {
  return analyseFlowMetadata({ definition, version, metadata: source, depth: 0 });
}

describe('API 68.0 Flow End elements', (): void => {
  it('describes End elements so that every connector has a known target', (): void => {
    const description = describeFlow(metadata(true));
    const names = new Set(description.elements.map((element) => element.name));
    expect(description.elements).to.deep.include({ name: 'END_ELEMENT_1', label: null, type: 'End' });
    expect(description.connectors.filter((connector) => !names.has(connector.target))).to.deep.equal([]);
  });

  it('keeps structural metrics unchanged when End elements are added', (): void => {
    const [before, after] = [metadata(false), metadata(true)];
    expect(analyseFlowMetrics(after, describeFlow(after))).to.deep.equal(
      analyseFlowMetrics(before, describeFlow(before))
    );
  });

  it('does not report a connected End element as unreachable', (): void => {
    const source = metadata(true);
    expect(analyseFlowLintMetadata(source, describeFlow(source))).to.deep.equal([]);
  });

  it('classifies added End elements as element changes', (): void => {
    const changes = compareFlowMetadata(metadata(false), metadata(true), { scopes: ['elements'] });
    expect(changes.map(({ kind, path }) => ({ kind, path }))).to.deep.equal([{ kind: 'added', path: '$.ends' }]);
  });

  it('reads a single End element from source as a collection', (): void => {
    expect(normaliseFlowSourceMetadata({ ends: { name: 'END_ELEMENT_1', locationX: '10' } })).to.deep.equal({
      ends: [{ name: 'END_ELEMENT_1', locationX: 10 }],
    });
  });
});

function comparedPaths(before: JsonObject, after: JsonObject): string[] {
  return compareFlowMetadata(before, after, { ignoreEndElements: true }).map((change) => change.path);
}

describe('Ignoring End elements in a comparison', (): void => {
  it('finds no change when a Flow is only re-saved', (): void => {
    expect(comparedPaths(metadata(false), metadata(true))).to.deep.equal([]);
    expect(comparedPaths(metadata(true), metadata(false))).to.deep.equal([]);
  });

  it('treats a null Tooling API connector as a path that ends the Flow', (): void => {
    const before = { assignments: [{ name: 'Set_First', connector: null }], ends: [] };
    const after = {
      assignments: [{ name: 'Set_First', connector: { targetReference: 'END_1' } }],
      ends: [{ name: 'END_1' }],
    };
    expect(comparedPaths(before, after)).to.deep.equal([]);
  });

  it('still reports a path that used to continue and now ends', (): void => {
    const before = { assignments: [{ name: 'Set_First', connector: { targetReference: 'Send_Email' } }] };
    const after = {
      assignments: [{ name: 'Set_First', connector: { targetReference: 'END_1' } }],
      ends: [{ name: 'END_1' }],
    };
    expect(comparedPaths(before, after)).to.deep.equal(['$.assignments[name="Set_First"].connector']);
  });

  it('still reports other edits made in the same save', (): void => {
    const after = { ...metadata(true), description: 'Edited' };
    expect(comparedPaths(metadata(false), after)).to.deep.equal(['$.description']);
  });

  it('leaves the compared metadata untouched', (): void => {
    const source = metadata(true);
    comparedPaths(source, metadata(false));
    expect(source).to.deep.equal(metadata(true));
  });
});
