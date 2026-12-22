/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { Connection } from '@salesforce/core';
import { z } from 'zod';

import { salesforceIdSchema } from '../schemas/flow.js';
import type { FlowApiVersionGateway } from '../types/flow.js';
import { parseSalesforceValue, queryAllTooling, queryByIds } from './tooling-query.js';

const apiVersionSchema = z.object({ Id: salesforceIdSchema, ApiVersion: z.number().nullable() });

export class ToolingFlowApiVersionGateway implements FlowApiVersionGateway {
  public constructor(private readonly connection: Connection) {}

  public async findApiVersions(versionIds: ReadonlyArray<string>): Promise<ReadonlyMap<string, number | null>> {
    const records = await queryByIds(this.connection, versionIds, {
      run: queryAllTooling,
      soql: (ids) => `SELECT Id, ApiVersion FROM Flow WHERE Id IN (${ids})`,
    });
    return new Map(
      records.map((record) => {
        const external = parseSalesforceValue(apiVersionSchema, record, 'Flow API version record');
        // Salesforce reports 0 for Flows saved before it recorded an API version, which began with 50.0.
        return [external.Id, external.ApiVersion === 0 ? null : external.ApiVersion];
      })
    );
  }
}
