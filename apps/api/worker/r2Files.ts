import type { FileStore, StoredFile } from '../src/files.js';

const PREFIX = 'files/';

/** Files in an R2 bucket, as `files/<workspace>/<file>`. */
export class R2FileStore implements FileStore {
  constructor(private readonly bucket: R2Bucket) {}

  async put(workspaceId: string, file: string, body: Uint8Array<ArrayBuffer>, name: string): Promise<void> {
    // Metadata travels as headers, which can't hold every character a name can.
    await this.bucket.put(this.key(workspaceId, file), body, { customMetadata: { name: encodeURIComponent(name) } });
  }

  async read(workspaceId: string, file: string): Promise<ReadableStream | null> {
    return (await this.bucket.get(this.key(workspaceId, file)))?.body ?? null;
  }

  async list(workspaceId: string): Promise<StoredFile[]> {
    const prefix = this.key(workspaceId, '');
    const found: StoredFile[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.bucket.list({ prefix, cursor, include: ['customMetadata'] });
      for (const object of page.objects) {
        const file = object.key.slice(prefix.length);
        found.push({
          file,
          name: decodeURIComponent(object.customMetadata?.name ?? file),
          bytes: object.size,
          uploadedAt: object.uploaded.toISOString(),
        });
      }
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return found;
  }

  async remove(workspaceId: string, file: string): Promise<void> {
    await this.bucket.delete(this.key(workspaceId, file));
  }

  async removeAll(workspaceId: string): Promise<void> {
    // Listing starts over each time, since the files just listed are gone.
    for (;;) {
      const { objects, truncated } = await this.bucket.list({ prefix: this.key(workspaceId, '') });
      if (objects.length > 0) await this.bucket.delete(objects.map((o) => o.key));
      if (!truncated) return;
    }
  }

  private key(workspaceId: string, file: string): string {
    return `${PREFIX}${workspaceId}/${file}`;
  }
}
