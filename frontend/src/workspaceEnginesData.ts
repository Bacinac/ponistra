import { isMessageKey } from './i18n';
import type { MessageKey } from './i18n/hr';
import { codeText } from './tree';
import type { Engine, RoleChoice } from './workspaceEngines';

/** Why the workspace refused an engine's chat or sign-in, in the owner's words. */
export function refusedText(code: string, t: (key: MessageKey) => string): string {
  const key = `workspace.refused.${code}`;
  return isMessageKey(key) ? t(key) : codeText(code, t);
}

/** The engines whose plan's limits stand in the side bar of Projects: signed in and not hidden
    (SA9). */
export function shownLimits(engines: Engine[], hidden: string[]): Engine[] {
  return engines.filter((engine) => engine.signedIn && !hidden.includes(engine.name));
}

export function roleLabel(role: RoleChoice) {
  return [role.engine, role.model, role.effort].filter(Boolean).join(' · ');
}
