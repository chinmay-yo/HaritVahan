// Start a server-side Monte Carlo job and poll it, exposing progress (features.md §11: runs show progress/status).
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../services/api";
import { invalidate } from "../../services/query";
import type { Job } from "../../services/types";

export function useMonteCarloRunner(studyId: string | null, onDone?: (job: Job) => void) {
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const poll = useCallback((jid: string) => {
    api.job(jid).then((j) => {
      setJob(j);
      if (j.status === "SUCCEEDED" || j.status === "FAILED") {
        if (studyId) invalidate(`runs:${studyId}`);
        doneRef.current?.(j);
      } else {
        timer.current = window.setTimeout(() => poll(jid), 400);
      }
    }).catch((e: Error) => setError(e));
  }, [studyId]);

  const start = useCallback(async (opts: { scenario_id: string; version_id?: string; runs: number; seed: number }) => {
    if (!studyId) return;
    setError(null);
    try {
      const j = await api.monteCarlo(studyId, opts);
      setJob(j);
      if (j.status === "SUCCEEDED" || j.status === "FAILED") {
        invalidate(`runs:${studyId}`);
        doneRef.current?.(j);
      } else poll(j.job_id);
    } catch (e) {
      setError(e as Error);
    }
  }, [studyId, poll]);

  const running = !!job && (job.status === "QUEUED" || job.status === "RUNNING");
  return { start, job, running, error, reset: () => { setJob(null); setError(null); } };
}
