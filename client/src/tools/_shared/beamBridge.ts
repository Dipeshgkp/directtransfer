/**
 * DirectTransfer Memory Bridge
 * Hands generated Blobs/Files directly into DirectTransfer's P2P sender state in memory.
 * Zero network round-trip, zero disk persistence, zero server uploads.
 */

let stagedBeamFiles: File[] = [];
type BeamListener = (files: File[]) => void;
const listeners = new Set<BeamListener>();

export function stageFilesForBeam(files: File[], navigateToSender?: () => void): void {
  stagedBeamFiles = files;
  listeners.forEach((cb) => cb(files));
  if (navigateToSender) {
    navigateToSender();
  }
}

export function getStagedBeamFiles(): File[] {
  return stagedBeamFiles;
}

export function consumeStagedBeamFiles(): File[] {
  const current = [...stagedBeamFiles];
  stagedBeamFiles = [];
  return current;
}

export function subscribeToStagedBeamFiles(cb: BeamListener): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
