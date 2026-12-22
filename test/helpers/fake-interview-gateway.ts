/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type {
  FlowInterviewDeletion,
  FlowInterviewGateway,
  FlowInterviewRecord,
} from '../../src/types/flow-interview.js';

/** Real interviews hold the 15-character version ID, so fixtures do too. */
export function interview(
  id: number,
  versionId: string | null,
  overrides: Partial<FlowInterviewRecord> = {}
): FlowInterviewRecord {
  return {
    id: `0Fo${String(id).padStart(12, '0')}AAA`,
    versionId: versionId === null ? null : versionId.slice(0, 15),
    status: 'Paused',
    label: `Interview ${id}`,
    currentElement: 'Wait_For_Reply',
    pauseReason: null,
    owner: 'Example User',
    createdDate: '2026-01-01T00:00:00.000+0000',
    lastModifiedDate: '2026-01-01T00:00:00.000+0000',
    ...overrides,
  };
}

export class FakeInterviewGateway implements FlowInterviewGateway {
  public readonly deletes: string[] = [];
  public readonly refusals = new Map<string, string>();
  public permissionChecks = 0;
  public deletable = true;
  public queryError?: Error;
  private records: FlowInterviewRecord[];

  public constructor(records: FlowInterviewRecord[]) {
    this.records = records;
  }

  public async findAll(): Promise<FlowInterviewRecord[]> {
    return this.matching(() => true);
  }

  public async findByVersions(versionIds: ReadonlyArray<string>): Promise<FlowInterviewRecord[]> {
    const wanted = new Set(versionIds.map((id) => id.slice(0, 15)));
    return this.matching(({ versionId }) => versionId !== null && wanted.has(versionId.slice(0, 15)));
  }

  public async findByIds(ids: ReadonlyArray<string>): Promise<FlowInterviewRecord[]> {
    const wanted = new Set(ids.map((id) => id.slice(0, 15)));
    return this.matching(({ id }) => wanted.has(id.slice(0, 15)));
  }

  public async assertDeletable(): Promise<void> {
    this.permissionChecks += 1;
    if (!this.deletable) {
      throw Object.assign(new Error('denied'), { name: 'FlowMutationPermissionDenied' });
    }
  }

  public async deleteInterviews(ids: ReadonlyArray<string>): Promise<FlowInterviewDeletion[]> {
    this.deletes.push(...ids);
    this.records = this.records.filter(({ id }) => !ids.includes(id) || this.refusals.has(id));
    return ids.map((id) => ({ id, error: this.refusals.get(id) ?? null }));
  }

  /** Stand in for someone else finishing an interview between planning and deletion. */
  public removeEarly(id: string): void {
    const original = this.deleteInterviews.bind(this);
    this.deleteInterviews = async (ids): Promise<FlowInterviewDeletion[]> =>
      (await original(ids)).map((result) => (result.id === id ? { id, error: 'entity is deleted' } : result));
  }

  private matching(predicate: (record: FlowInterviewRecord) => boolean): FlowInterviewRecord[] {
    if (this.queryError !== undefined) {
      throw this.queryError;
    }
    return this.records.filter(predicate);
  }
}
