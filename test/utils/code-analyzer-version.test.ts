/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { expect } from 'chai';

import {
  ensureSalesforceCodeAnalyzer,
  SalesforceCodeAnalyzerFlowService,
} from '../../src/services/salesforce-code-analyzer-flow-service.js';
import { isSupportedCodeAnalyzerVersion } from '../../src/utils/code-analyzer-version.js';
import { expectErrorName } from '../helpers/fake-flow-gateway.js';

function analyzerWith(version: string | undefined): SalesforceCodeAnalyzerFlowService {
  return new SalesforceCodeAnalyzerFlowService({
    run: async () => ({
      stdout: JSON.stringify([
        { name: '@salesforce/plugin-code-analyzer', type: 'user', ...(version === undefined ? {} : { version }) },
      ]),
    }),
  });
}

const consent = { canPrompt: true, noPrompt: false, confirm: async (): Promise<boolean> => true };

describe('Code Analyzer version support', (): void => {
  for (const version of ['5.17.0', '5.17.1', '5.18.0', '5.18.0-beta.1', '6.0.0', '5.17.0+build.4', '10.0.0']) {
    it(`accepts ${version}`, (): void => {
      expect(isSupportedCodeAnalyzerVersion(version)).to.equal(true);
    });
  }

  for (const version of ['5.16.0', '5.9.9', '4.99.99', '5.17.0-beta.1', 'latest', '', null]) {
    it(`rejects ${String(version)}`, (): void => {
      expect(isSupportedCodeAnalyzerVersion(version)).to.equal(false);
    });
  }
});

describe('Code Analyzer version guard', (): void => {
  it('allows a supported installation', async (): Promise<void> => {
    await ensureSalesforceCodeAnalyzer(analyzerWith('5.17.0'), consent);
  });

  it('stops before linting with a release that skips Flows', async (): Promise<void> => {
    await expectErrorName(ensureSalesforceCodeAnalyzer(analyzerWith('5.16.0'), consent), 'FlowCodeAnalyzerOutdated');
  });

  it('stops when the installed version cannot be determined', async (): Promise<void> => {
    await expectErrorName(ensureSalesforceCodeAnalyzer(analyzerWith(undefined), consent), 'FlowCodeAnalyzerOutdated');
  });
});
