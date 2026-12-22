/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import type { Connection } from '@salesforce/core';
import { expect } from 'chai';
import sinon from 'sinon';

import { ApexSoapExecuteAnonymous } from '../../src/services/apex-soap-execute-anonymous.js';

interface HttpRequest {
  method: string;
  url: string;
  body: string;
  headers: Record<string, string>;
}

interface DpopModules {
  DpopKey: { generate(options: object): Promise<object> };
  DpopTransport: new (key: object, options: object) => { httpRequest(request: HttpRequest): Promise<{ body: string }> };
}

const accessToken = '00D000000000001!token&with<xml';
const executionResponse = {
  Envelope: {
    Body: { executeAnonymousResponse: { result: { compiled: 'true', success: 'true', line: '-1', column: '-1' } } },
  },
};

/** Core does not export its DPoP transport, so load the installed files to test against the real implementation. */
async function loadDpopModules(): Promise<DpopModules> {
  const root = dirname(fileURLToPath(import.meta.resolve('@salesforce/core')));
  const load = async (path: string): Promise<unknown> => import(pathToFileURL(join(root, path)).href);
  const [key, transport] = await Promise.all([load('crypto/dpop.js'), load('org/dpopTransport.js')]);
  return { ...(key as object), ...(transport as object) } as DpopModules;
}

/** Records what the DPoP transport hands to its parent class for sending. */
function captureSentRequests(transport: DpopModules['DpopTransport']): HttpRequest[] {
  const sent: HttpRequest[] = [];
  const parent = Object.getPrototypeOf(transport.prototype) as { httpRequest(request: HttpRequest): Promise<unknown> };
  sinon.stub(parent, 'httpRequest').callsFake((request): Promise<unknown> => {
    sent.push(request);
    return Promise.resolve({ statusCode: 200, headers: {}, body: '' });
  });
  return sent;
}

async function dpopConnection({ DpopKey, DpopTransport }: DpopModules): Promise<Connection> {
  const key = await DpopKey.generate({ store: { store: (): Promise<void> => Promise.resolve() } });
  const transport = new DpopTransport(key, {
    session: (): object => ({ accessToken, tokenType: 'DPoP' }),
  });
  return {
    accessToken,
    instanceUrl: 'https://example.my.salesforce.com',
    getApiVersion: (): string => '68.0',
    getAuthInfoFields: (): { orgId: string } => ({ orgId: '00D000000000001' }),
    request: async (request: HttpRequest): Promise<unknown> => {
      await transport.httpRequest({
        ...request,
        headers: { ...request.headers, Authorization: `Bearer ${accessToken}` },
      });
      return executionResponse;
    },
  } as unknown as Connection;
}

function proofClaims(body: string): Record<string, unknown> {
  const proof = /<apex:DpopProofHeader><apex:proof>([^<]+)<\/apex:proof><\/apex:DpopProofHeader>/u.exec(body)?.[1];
  const payload = proof?.split('.')[1];
  if (payload === undefined) {
    throw new Error('The SOAP envelope does not contain a DPoP proof.');
  }
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>;
}

describe('ApexSoapExecuteAnonymous with a DPoP-bound session', (): void => {
  afterEach((): void => {
    sinon.restore();
  });

  it('builds an envelope that Salesforce core can sign with a DPoP proof', async (): Promise<void> => {
    const modules = await loadDpopModules();
    const sent = captureSentRequests(modules.DpopTransport);
    const connection = await dpopConnection(modules);

    await new ApexSoapExecuteAnonymous(connection).execute({ apexSource: 'System.debug(1);', logLevel: 'basic' });

    expect(sent).to.have.length(1);
    const claims = proofClaims(sent[0]?.body ?? '');
    expect(sent[0]?.headers).not.to.have.property('Authorization');
    expect(claims).to.include({
      htm: 'POST',
      htu: 'https://example.my.salesforce.com/services/Soap/s/68.0/00D000000000001',
    });
    expect(claims).to.have.property('ath');
  });
});
