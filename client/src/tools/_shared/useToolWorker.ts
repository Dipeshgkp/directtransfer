import { useState, useRef, useCallback, useEffect } from 'react';
import {
  ToolInputFile,
  ToolWorkerRequest,
  ToolWorkerResponse,
  ToolResultFile,
} from './workerContract.js';

export interface UseToolWorkerOptions {
  workerFactory: () => Worker;
}

export interface WorkerProgressState {
  current: number;
  total: number;
  percentage: number;
  stage: string;
}

export function useToolWorker({ workerFactory }: UseToolWorkerOptions) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<WorkerProgressState | null>(null);
  const [results, setResults] = useState<ToolResultFile[] | null>(null);
  const [stats, setStats] = useState<{ originalSize: number; newSize: number; meta?: Record<string, unknown> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const activeRequestId = useRef<string | null>(null);

  const cleanupWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    activeRequestId.current = null;
    setIsProcessing(false);
  }, []);

  useEffect(() => {
    return () => {
      cleanupWorker();
    };
  }, [cleanupWorker]);

  const cancel = useCallback(() => {
    if (workerRef.current && activeRequestId.current) {
      try {
        workerRef.current.postMessage({
          id: activeRequestId.current,
          action: 'cancel',
          files: [],
          options: {},
        } as ToolWorkerRequest);
      } catch {
        // Ignore postMessage failure on terminating worker
      }
    }
    cleanupWorker();
    setError('Operation cancelled by user.');
    setErrorCode('CANCELLED');
    setIsProcessing(false);
    setProgress(null);
  }, [cleanupWorker]);

  const processFiles = useCallback(
    async <O>(files: File[], options: O, extraMeta?: Array<{ rotation?: number }>) => {
      cleanupWorker();
      setError(null);
      setErrorCode(null);
      setResults(null);
      setStats(null);
      setIsProcessing(true);
      setProgress({ current: 0, total: files.length, percentage: 0, stage: 'Reading files...' });

      const reqId = `req_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      activeRequestId.current = reqId;

      try {
        // Read file buffers
        const inputFiles: ToolInputFile[] = [];
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const buffer = await file.arrayBuffer();
          inputFiles.push({
            name: file.name,
            type: file.type || 'application/octet-stream',
            size: file.size,
            buffer,
            rotation: extraMeta?.[i]?.rotation || 0,
          });
        }

        // Initialize fresh worker instance
        const worker = workerFactory();
        workerRef.current = worker;

        worker.onmessage = (event: MessageEvent<ToolWorkerResponse>) => {
          const data = event.data;
          if (!data || data.id !== activeRequestId.current) return;

          if (data.type === 'progress') {
            setProgress({
              current: data.current,
              total: data.total,
              percentage: data.percentage,
              stage: data.stage,
            });
          } else if (data.type === 'done') {
            setResults(data.results);
            setStats({
              originalSize: data.originalSize,
              newSize: data.newSize,
              meta: data.meta,
            });
            setIsProcessing(false);
            setProgress(null);
            cleanupWorker();
          } else if (data.type === 'error') {
            setError(data.error);
            setErrorCode(data.code || 'UNKNOWN');
            setIsProcessing(false);
            setProgress(null);
            cleanupWorker();
          }
        };

        worker.onerror = (err) => {
          console.error('[ToolWorker Error]:', err);
          setError(err.message || 'Worker encountered an unexpected error.');
          setErrorCode('UNKNOWN');
          setIsProcessing(false);
          setProgress(null);
          cleanupWorker();
        };

        const request: ToolWorkerRequest<O> = {
          id: reqId,
          action: 'process',
          files: inputFiles,
          options,
        };

        // Transfer array buffers to worker memory without copying where supported
        const transferables: Transferable[] = inputFiles
          .map((f) => f.buffer)
          .filter(Boolean);

        worker.postMessage(request, transferables);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to prepare files for processing.';
        setError(msg);
        setIsProcessing(false);
        setProgress(null);
        cleanupWorker();
      }
    },
    [cleanupWorker, workerFactory]
  );

  const reset = useCallback(() => {
    cleanupWorker();
    setError(null);
    setErrorCode(null);
    setResults(null);
    setStats(null);
    setProgress(null);
    setIsProcessing(false);
  }, [cleanupWorker]);

  return {
    isProcessing,
    progress,
    results,
    stats,
    error,
    errorCode,
    processFiles,
    cancel,
    reset,
  };
}
