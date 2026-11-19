/**
 * Origin Private File System (OPFS) Streaming Storage
 * Enables zero-RAM streaming of multi-gigabyte files (up to 10GB+) directly to disk.
 */

export class OpfsStorage {
  private static isAvailable: boolean | null = null;
  private handles: Map<number, FileSystemFileHandle> = new Map();
  private writables: Map<number, FileSystemWritableFileStream> = new Map();

  public static async checkAvailable(): Promise<boolean> {
    if (OpfsStorage.isAvailable !== null) return OpfsStorage.isAvailable;
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.storage &&
        typeof navigator.storage.getDirectory === 'function'
      ) {
        const root = await navigator.storage.getDirectory();
        const testHandle = await root.getFileHandle('__opfs_test.tmp', { create: true });
        const testWritable = await testHandle.createWritable();
        await testWritable.write(new Uint8Array([1, 2, 3]));
        await testWritable.close();
        await root.removeEntry('__opfs_test.tmp');
        OpfsStorage.isAvailable = true;
      } else {
        OpfsStorage.isAvailable = false;
      }
    } catch {
      OpfsStorage.isAvailable = false;
    }
    return OpfsStorage.isAvailable;
  }

  public async initFile(fileIndex: number): Promise<boolean> {
    try {
      const root = await navigator.storage.getDirectory();
      const safeName = `directtransfer_stream_${fileIndex}_${Date.now()}.bin`;
      const fileHandle = await root.getFileHandle(safeName, { create: true });
      const writable = await fileHandle.createWritable({ keepExistingData: true });
      this.handles.set(fileIndex, fileHandle);
      this.writables.set(fileIndex, writable);
      return true;
    } catch (err) {
      console.warn('[OPFS] File initialization failed, using memory fallback:', err);
      return false;
    }
  }

  public async writeChunk(fileIndex: number, offset: number, chunk: ArrayBuffer): Promise<boolean> {
    const writable = this.writables.get(fileIndex);
    if (!writable) return false;
    try {
      await writable.seek(offset);
      await writable.write(chunk);
      return true;
    } catch (err) {
      console.warn('[OPFS] Chunk write failed:', err);
      return false;
    }
  }

  public async finalizeFile(fileIndex: number, mimeType: string): Promise<Blob | null> {
    const writable = this.writables.get(fileIndex);
    const handle = this.handles.get(fileIndex);
    if (!handle) return null;
    try {
      if (writable) {
        await writable.close();
        this.writables.delete(fileIndex);
      }
      const rawFile = await handle.getFile();
      return new Blob([rawFile], { type: mimeType });
    } catch (err) {
      console.error('[OPFS] Finalize file failed:', err);
      return null;
    }
  }

  public async cleanup(): Promise<void> {
    for (const writable of this.writables.values()) {
      try {
        await writable.close();
      } catch {}
    }
    this.writables.clear();

    for (const handle of this.handles.values()) {
      try {
        const root = await navigator.storage.getDirectory();
        await root.removeEntry(handle.name);
      } catch {}
    }
    this.handles.clear();
  }
}
