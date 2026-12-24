import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';

/**
 * Keeps uploaded files in a folder on this computer. Its own class, so S3 can
 * replace it later without touching the rest.
 * `name` must be made by us, never by the user: "../../.env" is a name too.
 */
@Injectable()
export class FileStorage {
  private readonly folder: string;

  constructor(config: ConfigService<Env, true>) {
    this.folder = config.get('UPLOAD_DIR', { infer: true });
  }

  async save(name: string, content: Buffer): Promise<void> {
    await mkdir(this.folder, { recursive: true });
    // wx: fail if the file exists, never overwrite one.
    await writeFile(join(this.folder, name), content, { flag: 'wx' });
  }

  read(name: string): Promise<Buffer> {
    return readFile(join(this.folder, name));
  }

  /** No error if the file is already gone. */
  async remove(name: string): Promise<void> {
    await rm(join(this.folder, name), { force: true });
  }
}
