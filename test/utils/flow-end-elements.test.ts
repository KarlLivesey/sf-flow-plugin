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
