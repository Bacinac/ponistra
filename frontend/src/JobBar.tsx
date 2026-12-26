import { useSyncExternalStore } from 'react';
import { ApiError, deleteJson } from './api';
import { LinkButton, Status } from './controls';
import { useI18n } from './i18n';
import type { MessageKey } from './i18n/hr';
import { shownJobs, subscribeJobs, type Job, type JobKind } from './jobs';

const DOING: Record<JobKind, MessageKey> = {
  docx: 'job.saving',
  docm: 'job.saving',
  pdf: 'job.saving',
  xlsx: 'job.saving',
  csv: 'job.saving',
  xlsm: 'job.saving',
  pptx: 'job.saving',
  pptm: 'job.saving',
  ponx: 'job.saving',
  import: 'job.import',
  into: 'job.import',
  reimport: 'job.import',
  copy: 'job.copy',
  compose: 'job.compose',
  redact: 'job.redact',
  scan: 'job.scan',
  links: 'job.import',
  personal: 'job.saving',
  'mail-move': 'job.mailMove',
  checksum: 'job.checksum',
  print: 'job.print',
  opened: 'job.import',
  unpack: 'job.unpack',
};

async function cancel(job: Job) {
  try {
    await deleteJson(`/api/jobs/${job.id}`);
  } catch (error) {
    // It started a moment ago and makes what cannot be unmade; it goes on, shown as it runs.
    if (!(error instanceof ApiError && error.code === 'not_cancellable')) throw error;
  }
}

/** The user's jobs under way in this window, each with Cancel while it may be given up. */
export function JobBar() {
  const { t } = useI18n();
  const jobs = useSyncExternalStore(subscribeJobs, shownJobs);
  if (jobs.length === 0) return null;
  return (
    <div
      role="status"
      className="fixed right-4 bottom-4 z-40 flex max-w-[calc(100vw-2rem)] flex-col gap-1 rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink shadow-lg"
    >
      {jobs.map(({ job, name }) => (
        <p key={job.id} className="flex items-center gap-2">
          <Status state="busy" label={t(DOING[job.kind])} />
          <span className="truncate">
            {t(DOING[job.kind])}: {name}
            <span className="text-muted"> · {t(`job.${job.state as 'waiting' | 'running'}`)}</span>
          </span>
          {job.cancellable && (
            <LinkButton onClick={() => void cancel(job)} className="shrink-0 px-2 font-medium">
              {t('tree.cancel')}
            </LinkButton>
          )}
        </p>
      ))}
    </div>
  );
}
