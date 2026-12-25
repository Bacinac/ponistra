import { Boxes, Container, Monitor, Network, Server, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { pageOf, type HostLine } from '../containers/data';
import { useHostSaid } from '../containers/guest';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { Status } from '../controls';
import type { Said } from '../machines/Line';
import { hrefOf, useServerSaid } from '../watches/servers';
import { refusalText, useSites, type Site, type Computer } from './data';
import { workstation } from './taskbar';
import type { Machine } from './order';

export function replacedBy(name: string, t: (key: MessageKey) => string) {
  return t('computers.replacedBy').replace('{name}', name);
}

/** Whether a computer that should answer does not: a server, neither replaced nor gone. */
const lost = (computer: Computer) =>
  !computer.connected && !computer.replaced_by && !computer.left_at && !workstation(computer);

/** Whether a computer is connected, with when it was last seen or what replaced it. */
export function useComputerSaid() {
  const { t, formatDate } = useI18n();
  return (computer: Computer): Said => {
    if (computer.connected) return { state: 'ok', label: t('computers.connected') };
    if (computer.replaced_by) return { state: 'off', label: replacedBy(computer.replaced_by, t) };
    const label = computer.seen_at
      ? `${t('computers.offline')} · ${t('computers.seen')} ${formatDate(computer.seen_at)}`
      : t('computers.offline');
    return { state: lost(computer) ? 'unreachable' : 'off', label };
  };
}

function NodeLink({
  to,
  name,
  icon: Icon,
  state,
}: {
  to: string;
  name: string;
  icon: LucideIcon;
  state?: Said;
}) {
  return (
    <Link
      to={to}
      className="flex min-w-0 items-center gap-2 rounded-xl border border-line bg-raised p-1.5 pr-3 text-sm font-medium hover:border-accent hover:bg-hover"
    >
      <span className="ponistra-symbol">
        <Icon size={18} aria-hidden />
      </span>
      <span className="min-w-0 flex-1 truncate" title={name}>
        {name}
      </span>
      {state && <Status {...state} />}
    </Link>
  );
}

function Branches({
  machines,
  hosts,
  sites = [],
}: {
  machines: Machine[];
  hosts: HostLine[];
  sites?: Site[];
}) {
  const { t } = useI18n();
  const hostSaid = useHostSaid();
  const computerSaid = useComputerSaid();
  const serverSaid = useServerSaid();
  const linkHost = (host: HostLine) => (
    <NodeLink
      key={host.host}
      icon={Container}
      to={pageOf(host.host)}
      name={host.guest || host.name}
      state={hostSaid(host)}
    />
  );
  return (
    <section aria-label={t('computers.infrastructure')} className="ponistra-card p-4">
      <h2 className="ponistra-section mb-4 flex items-center gap-2">
        <Boxes className="text-accent" size={18} aria-hidden />
        {t('computers.infrastructure')}
      </h2>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] items-start gap-4">
        {machines.map(({ computer, server, name, id, group }) => {
          if (server)
            return (
              <NodeLink
                key={id}
                icon={Server}
                to={hrefOf(server)}
                name={name}
                state={serverSaid(server)}
              />
            );
          const children = hosts.filter((host) => host.computer === id);
          const networks = sites.filter((site) =>
            site.machines.some((machine) => machine.computer === id),
          );
          return (
            <div key={id} className="min-w-0">
              <NodeLink
                icon={group === 'servers' ? Server : Monitor}
                to={`/computers/${id}`}
                name={name}
                state={computerSaid(computer)}
              />
              {(children.length > 0 || networks.length > 0) && (
                <div className="ml-6 flex flex-col [&>*]:relative [&>*]:mt-2 [&>*]:ml-4 [&>*]:before:absolute [&>*]:before:bottom-1/2 [&>*:first-child]:before:h-[calc(50%_+_10px)] [&>*]:before:right-full [&>*]:before:h-[calc(100%_+_10px)] [&>*]:before:w-4 [&>*]:before:rounded-bl-lg [&>*]:before:border-b [&>*]:before:border-l [&>*]:before:border-accent/40">
                  {networks.map((site) => (
                    <NodeLink
                      key={site.id}
                      icon={Network}
                      to={`/computers/sites/${site.id}?tab=map`}
                      name={site.name}
                    />
                  ))}
                  {children.map(linkHost)}
                </div>
              )}
            </div>
          );
        })}
        {hosts.filter((host) => !host.computer).map(linkHost)}
      </div>
    </section>
  );
}

function WithSites(props: { machines: Machine[]; hosts: HostLine[] }) {
  const { t } = useI18n();
  const sites = useSites();
  return (
    <>
      {sites.error && (
        <p role="alert" className="text-sm text-danger">
          {refusalText(sites.error, t)}
        </p>
      )}
      <Branches {...props} sites={sites.data?.sites} />
    </>
  );
}

export function Infrastructure({
  canAdd,
  ...props
}: {
  canAdd: boolean;
  machines: Machine[];
  hosts: HostLine[];
}) {
  return canAdd ? <WithSites {...props} /> : <Branches {...props} />;
}
