import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isFileName, type FileStore, type StoredFile } from './files.js';

const missing = (err: unknown): null => {
  if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
  throw err;
};

/** Files in a folder, one folder per workspace, for the Node server. A `.name` file next to each holds what the person called it. */
export class FolderFileStore implements FileStore {
  constructor(private readonly folder: string) {}

  async put(workspaceId: string, file: string, body: Uint8Array<ArrayBuffer>, name: string): Promise<void> {
    const target = this.at(workspaceId, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(`${target}.name`, name);
    // Renamed into place, so nobody reads half a file.
    await writeFile(`${target}.part`, body);
    await rename(`${target}.part`, target);
  }

  async read(workspaceId: string, file: string): Promise<Uint8Array<ArrayBuffer> | null> {
    return readFile(this.at(workspaceId, file)).catch(missing);
  }

  async list(workspaceId: string): Promise<StoredFile[]> {
    const files = ((await readdir(this.at(workspaceId)).catch(missing)) ?? []).filter(isFileName);
    const found = await Promise.all(
      files.map(async (file) => {
        const target = this.at(workspaceId, file);
        const [info, name] = await Promise.all([stat(target).catch(missing), readFile(`${target}.name`, 'utf8').catch(missing)]);
        return info && { file, name: name ?? file, bytes: info.size, uploadedAt: info.mtime.toISOString() };
      }),
    );
    return found.filter((f) => f !== null);
  }

  async remove(workspaceId: string, file: string): Promise<void> {
    await rm(this.at(workspaceId, file), { force: true });
    await rm(this.at(workspaceId, `${file}.name`), { force: true });
  }

  async removeAll(workspaceId: string): Promise<void> {
    await rm(this.at(workspaceId), { recursive: true, force: true });
  }

  private at(workspaceId: string, file = ''): string {
    // Callers check these too. A slip here could delete other folders.
    if (!/^[A-Za-z0-9_-]+$/.test(workspaceId)) throw new Error('Not a workspace id');
    return path.join(this.folder, workspaceId, file);
  }
}
