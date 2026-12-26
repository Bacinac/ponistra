# What an agent can do

A connected agent reads, searches and writes through Ponistra's tools, always with the rights of the person who connected it.

## How to use it

1. Connect the agent under {t:settings.title}, {t:agents.title}.
2. Ask the agent in its own window to find, read or prepare something in Ponistra.
3. Review what the agent writes into a document and accept or reject it as proposals.
4. Open a reply the agent drafted over the message, or a new message among those you have not sent, then send or drop it.

## How it works

An agent can read:

- who it is and on whose behalf it works;
- search results among documents, files, mail, events, tasks and people, as in the search box;
- a folder's content, your documents, what is shared with you and the company's folders;
- a document's tabs, a file's text page by page and a board's page;
- the latest messages of a folder, yours or a shared mailbox's you read, the unread alone if it asks;
- a message with its attachments, the images its text shows but logos and signatures' pictures, and an attachment's text; the file itself only by saving it into Files;
- the places of Files it may use: your documents, the company's folders and the network locations you reach;
- your calendars, events, tasks and contacts;
- your mail [collections](help:mail/collections);
- the articles of this help, in your language;
- how an action it started went;
- for an administrator, the sites' networks as their page shows them, with the revision each computer holds.

With every document, file and folder the agent also gets the address you open it at, so it can give it to you as a link.

An agent can write:

- a new empty document, into a chosen folder or at the top of your documents;
- text into a tab, as proposals you accept or reject, in the action {t:action.agentEdit} that is undone at once;
- the actions of the document's menu, except accepting and rejecting proposals and actions over several documents;
- a mail attachment saved into Files as a new file, in {t:action.mailAttachmentSave}: into your documents, a network location or, for the owner, a project of the code workspace, in a folder made where it is missing; a name the folder already holds gets the next number, so nothing is replaced;
- a draft reply, forward or new message, which you send, carrying files from Files that you see among the attachments before sending;
- actions on messages, at once and in Ponistra only: read and unread, the flag, moving to a folder, snoozing, waiting for an answer, blocking senders and a rule for where their mail goes, adding to your collection from your own mailbox only, in a shared mailbox only where you may change it;
- an event in a calendar, without attendees, and a task;
- a link on your page of links, in the group it names;
- a board, a page of HTML you open in Ponistra, with the data the board keeps;
- for an administrator, a site's publications, DNS names and devices, added, changed or removed and saved as when you save its page, sent to its computers at once.

A chat that [Projects](help:agents/projects) runs in your code workspace can also, whichever agent runs it:

- read and update its own working state, which Ponistra carries to another engine when you continue the chat there,
- see the other chats of its project, what each is doing, and the project's open rounds;
- send another chat a message, which that chat reads once it is not waiting on you;
- open a round of chats, choose the engine and model for the round or for each task where you left the choice open, start the round, close it and report completion. The round records each role's engine, requested model and confirmation from the engine.
- tell its round's coordinator whether its task is done, still under way or waiting on your decision.

A workspace that runs an older release than Ponistra lacks a tool brought in after it: the chat then hears that the workspace is older, and gets the tool once the workspace is restarted on the installation's release: with {t:workspace.restart} on the {t:rail.projects} page or, where it runs elsewhere, there.

## Limits

- An agent deletes nothing, except data a board keeps and a site's publications, DNS names and devices.
- An agent changes a site, or saves an attachment into a location, without asking you to confirm again: the consent that let it in was confirmed, a site's every change is in the journal, and a saved attachment only adds a file.
- An agent does not send mail and does not add attendees to an event.
- An agent does not delete messages for good and does not sort them with the installation's model; it can move them to {t:mail.role.trash}.
- When an agent rewrites a board, its previous page stays as a version.
- A link whose address is already in the group stays as you left it.

## Related

- [Connecting an outside agent](help:agents/connecting)
- [Proposals](help:ai/proposals)
- [Actions and Claude](help:ai/actions)
