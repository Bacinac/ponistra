import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError, getJson } from './api';
import { RunBar } from './editor/RunBar';
import { stopRun, undoRun, UNDER_WAY, type Run } from './editor/runs';
import { nodeHref, TREE, useOpen, useTreeChange, type TreeNode } from './tree';

const CHECK_EVERY = 2000;

/** A run over documents and the document it writes into. */
export interface Gathering {
  run: Run;
  document: TreeNode;
}

/** The run as the server has it, asked now and then while it is under way; once it ends, the
 * folders are listed again with the document it wrote. */
function useFollowed(run: Run | null) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ['run', run?.id],
    queryFn: async () => {
      const found = (await getJson<{ run: Run }>(`/api/runs/${run!.id}`)).run;
      if (!UNDER_WAY.has(found.state)) void queryClient.invalidateQueries({ queryKey: TREE });
      return found;
    },
    enabled: run !== null,
    initialData: run ?? undefined,
    refetchInterval: ({ state }) =>
      state.data && UNDER_WAY.has(state.data.state) ? CHECK_EVERY : false,
  });
}

/** The run as it goes, stopped, taken back or its document opened from its bar, and why it
 * failed, or why stopping or taking it back did. */
export function useFollowedRun(started: Gathering | null, onClose: () => void, inline = false) {
  const opened = useOpen();
  const run = useFollowed(started?.run ?? null).data;
  const undo = useTreeChange(undoRun);
  const [stopping, setStopping] = useState<Error | null>(null);
  const under = run !== undefined && UNDER_WAY.has(run.state);
  const failed =
    run?.state === 'failed' ? new ApiError(`/api/runs/${run.id}`, 422, run.error) : null;
  const bar = run && started && (under || run.state === 'done' || run.state === 'stopped') && (
    <RunBar
      inline={inline}
      running={
        under
          ? [
              {
                run: run.id,
                action: run.action,
                user: null,
                model: run.model,
                through: run.items?.through,
                of: run.items?.of,
              },
            ]
          : []
      }
      done={under ? null : run}
      onStop={(id) => {
        setStopping(null);
        stopRun(id).catch(setStopping);
      }}
      onUndo={() => undo.mutate(run.id, { onSuccess: onClose })}
      onClose={onClose}
      onOpen={() => opened(nodeHref(started.document))}
    />
  );
  return {
    bar,
    failure: undo.error ?? stopping ?? failed,
    reset: () => {
      undo.reset();
      setStopping(null);
    },
  };
}
