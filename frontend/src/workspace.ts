import { useCallback } from 'react';
import { useNavigate, type NavigateFunction } from 'react-router';
import { openBeside } from './meetingWindow';

/** The Projects page in a window of its own beside the app, placed as a meeting's. */
export const BESIDE = '/workspace/beside';
const NAMED = 'ponistra-projects';

/** Opens the Projects page beside the app, or brings its window forward; false where the browser
    keeps it from opening. */
export function setAside(): boolean {
  return openBeside(NAMED, BESIDE);
}

/** Going to Projects at `query`: on a computer its own window beside the app, as a meeting's, so
    that the rest of the app stays free; on a phone, or where the browser keeps the window from
    opening, here, saying so. */
function toProjects(navigate: NavigateFunction, query = '') {
  if (!matchMedia('(pointer: fine)').matches) void navigate(`/workspace${query}`);
  else if (!openBeside(NAMED, `${BESIDE}${query}`))
    void navigate(`/workspace${query}`, { state: { blocked: true } });
}

export function useGoToProjects(): () => void {
  const navigate = useNavigate();
  return useCallback(() => toProjects(navigate), [navigate]);
}

/** A new chat on Projects in the project's `folder` with `prompt` written in, waiting for the
    owner's Enter (`FOLDER` and `PROMPT` of its address). */
export function useStartChat(): (folder: string, prompt: string) => void {
  const navigate = useNavigate();
  return useCallback(
    (folder: string, prompt: string) =>
      toProjects(navigate, `?${new URLSearchParams({ [FOLDER]: folder, [PROMPT]: prompt })}`),
    [navigate],
  );
}

export const FOLDER = 'folder';
export const PROMPT = 'prompt';
