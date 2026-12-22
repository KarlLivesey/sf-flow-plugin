/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

import { flowGitEnvironment } from '../../src/utils/flow-git-environment.js';

const execute = promisify(execFile);
const IDENTITY = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgSign=false'];

/** A disposable Git repository, isolated from any hook's inherited repository. */
export class FlowGitFixture {
  private constructor(public readonly directory: string) {}

  public static async create(): Promise<FlowGitFixture> {
    const fixture = new FlowGitFixture(await mkdtemp(join(tmpdir(), 'flow git fixture ')));
    await fixture.git('init', '-q', '-b', 'main');
    return fixture;
  }

  public async git(...args: string[]): Promise<string> {
    const { stdout } = await execute('git', args, { cwd: this.directory, env: flowGitEnvironment() });
    return stdout.trim();
  }

  public async write(name: string, body = ''): Promise<void> {
    const file = join(this.directory, `${name}.flow-meta.xml`);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(
      file,
      `<Flow xmlns="http://soap.sforce.com/2006/04/metadata"><label>Example</label><processType>AutoLaunchedFlow</processType><status>Active</status>${body}</Flow>`
    );
  }

  public async remove(name: string): Promise<void> {
    await rm(join(this.directory, `${name}.flow-meta.xml`));
  }

  public async commit(message = 'fixture'): Promise<string> {
    await this.git('add', '-A');
    await this.git(...IDENTITY, 'commit', '-qm', message);
    return this.git('rev-parse', 'HEAD');
  }

  public async dispose(): Promise<void> {
    await rm(this.directory, { recursive: true, force: true });
  }
}
