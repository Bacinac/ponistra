import { Bot, FolderCog } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useSession } from './auth';
import { AgentFolderDialog } from './board';
import { Button } from './controls';
import { useI18n } from './i18n';
import { MenuItem } from './menu';
import { covers, type Role, type TreeNode } from './tree';
import { useStartChat } from './workspace';

/** The board's agent (S7): a new chat on Projects, in the folder the board's owner chose for it,
 * with the task of carrying out the answers written on the board waiting for the owner's Enter.
 * The page itself opens nothing, as its sandbox lets it go nowhere. */
export function useBoardAgent(
  node: Pick<TreeNode, 'id' | 'title' | 'agent_folder'>,
  role: Role,
  board: boolean,
): { button: ReactNode; item: ReactNode } {
  const { t } = useI18n();
  const held = Boolean(useSession().data?.user?.workspace);
  const startChat = useStartChat();
  const [choosing, setChoosing] = useState<'send' | 'choose' | null>(null);
  const choosable = covers(role, 'edit');
  if (!board || !held || !(node.agent_folder || choosable)) return { button: null, item: null };
  const send = (folder: string) =>
    startChat(
      folder,
      t('board.agentPrompt').replace('{title}', node.title).replace('{id}', node.id),
    );
  return {
    button: (
      <>
        <Button onClick={() => (node.agent_folder ? send(node.agent_folder) : setChoosing('send'))}>
          <Bot size={16} aria-hidden />
          <span className="sr-only sm:not-sr-only">{t('board.agent')}</span>
        </Button>
        {choosing && (
          <AgentFolderDialog
            node={node}
            sending={choosing === 'send'}
            onChosen={(folder) => {
              setChoosing(null);
              if (choosing === 'send') send(folder);
            }}
            onClose={() => setChoosing(null)}
          />
        )}
      </>
    ),
    item: (
      <MenuItem
        icon={FolderCog}
        label={t('board.agentFolder')}
        disabled={!choosable}
        onSelect={() => setChoosing('choose')}
      />
    ),
  };
}
