/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { readdir } from 'node:fs/promises';

import type { Command } from '@oclif/core';
import { expect } from 'chai';

const commandDirectory = new URL('../../../src/commands/flow/', import.meta.url);

/** The command framework treats a default value as use of the flag, so its rules would apply to every run. */
describe('flow command flag rules', (): void => {
  it('does not give a default to a boolean flag that needs another flag', async (): Promise<void> => {
    const files = (await readdir(commandDirectory)).filter((file) => file.endsWith('.ts'));
    const commands = await Promise.all(
      files.map(async (file) => {
        const module = (await import(new URL(file, commandDirectory).href)) as { default: typeof Command };
        return { file, flags: Object.entries(module.default.flags) };
      })
    );
    const broken = commands.flatMap(({ file, flags }) =>
      flags
        .filter(([, flag]) => flag.type === 'boolean' && flag.default !== undefined)
        .filter(([, flag]) => flag.dependsOn !== undefined || flag.relationships !== undefined)
        .map(([name]) => `${file} --${name}`)
    );
    expect(commands.length).to.be.greaterThan(20);
    expect(broken).to.deep.equal([]);
  });
});
