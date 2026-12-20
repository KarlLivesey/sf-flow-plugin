/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { AuthInfo, Connection, Org } from '@salesforce/core';
import sinon from 'sinon';

export function createTestConnection(username = 'admin@example.com', version = '65.0'): Connection {
  const authInfo = sinon.createStubInstance(AuthInfo);
  authInfo.getUsername.returns(username);
  return new Connection({ authInfo, connectionOptions: { version } });
}

export function createCommandOrg(username = 'admin@example.com'): sinon.SinonStubbedInstance<Org> {
  const connection = createTestConnection(username);
  const org = sinon.createStubInstance(Org);
  org.getConnection.returns(connection);
  org.getUsername.returns(username);
  return org;
}
