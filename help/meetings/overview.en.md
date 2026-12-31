# Meetings

A meeting is a video call inside Ponistra: colleagues join by its link, and people outside the installation as guests.

## How to use it

### Joining a meeting

1. You open a meeting with the {t:meeting.join} button in an event, on the Today page or in a conversation, and a new meeting with the {t:meeting.now} button in conversations.
2. Before joining you see your camera's picture and who is already in ({t:meeting.present}), or {t:meeting.nobody}
3. With the switches {t:meeting.micOff} and {t:meeting.cameraOff} you join with the microphone or camera off; {t:meeting.devices} chooses the {t:meeting.camera}, the {t:meeting.microphone} and the {t:meeting.speaker}, which the device keeps for the next meeting, and the background and the sound's processing ([The camera's picture and sound in a meeting](help:meetings/camera)).
4. Press {t:meeting.join}, or {t:tree.cancel} to give up.

### In the meeting

- {t:meeting.micOff} and {t:meeting.micOn}, {t:meeting.cameraOff} and {t:meeting.cameraOn} turn the microphone and camera off and on.
- {t:meeting.share} opens a menu: {t:meeting.shareTab}, {t:meeting.shareWindow} or {t:meeting.shareScreen}, which the browser then offers first; while you share, {t:meeting.stopSharing} stands in their place.
- {t:meeting.share} → {t:meeting.prepared} offers what is prepared for the meeting: a board goes on the stage for everyone in the meeting, guests too, and {t:meeting.stopSharing} takes it down; any other address opens in a new tab, which you then share, and {t:meeting.openTabs} opens them all at once. When nothing is prepared, the menu says {t:meeting.nothingPrepared}
- {t:meeting.editTabs} opens {t:meeting.tabsTitle}, the same for everyone in the meeting: the address field offers your boards, the tabs of your earlier meetings, your favourites, links and recent documents, narrowed as you type; choosing one or {t:meeting.addTab} adds it and {t:meeting.removeTab} takes it off the list. Items show by name: a document and a board by their title, a link of yours by its name, anything else by its address. A click on a board in the list puts it on the stage, and the board on the stage carries a check here and in the menu; a click on another address opens it in a new tab. The browser does not give Ponistra the list of your open tabs; only its own sharing window offers them.
- {t:meeting.float} opens a small window above all others with a red frame, the picture of what you share and the button {t:meeting.stopSharing}.
- {t:chat.messages} opens the meeting's conversation beside the picture; the number on the button says how many messages you have not read.
- {t:meeting.nextScreen} moves the meeting's window to another screen, when the computer has one.
- {t:recording.start} records the meeting, and what is said becomes its minutes ([Recording a meeting](help:meetings/recording)).
- The number beside the title says how many people are in ({t:meeting.people}).
- {t:meeting.leave} leaves the meeting; after that {t:meeting.rejoin} takes you back in, and {t:meeting.back} leads back.

## How it works

On installations with server video processing, your device sends one camera stream. From three active cameras, the server puts them together in a gallery. The active speaker appears in a separate, larger picture after speaking for a moment. The gallery and speaker can arrive at different resolutions depending on your connection and screen. Screen sharing and sound travel separately.

A Ponistra meeting opens in a window of its own beside your work. If the browser does not allow a window of its own, the meeting opens in the same tab with a warning above it to allow pop-ups for the site.

A new meeting is made only when you join it or invite someone; if you close it before that, nothing stays. Every meeting has its own conversation, which stays after the call; while the meeting is in progress, that conversation stands at the top of every member's conversations, so you join it from another device of yours too, each as a participant of its own. While you share, the cameras keep the whole stage, and below them a small picture of what you share ({t:meeting.sharingTab}, {t:meeting.sharingWindow} or {t:meeting.sharingScreen}) with the button {t:meeting.stopSharing}. When someone else shares, their sharing takes the stage with the cameras beside it. In a meeting made for a workstation's remote help, the shared screen fills the whole stage. The meeting's own tab is not offered for sharing. While you share a tab, the browser offers on the tab you are on to share it instead, so the tabs change with one click, without the sharing ending. Everyone in the meeting sees the board you share in their own browser, sharp and live: when its data or its page changes, it changes for everyone. They can only read it, and only while both you and they are in the call; when you leave the call, the board leaves the stage. While a board is on the stage, no screen and no other board is shared.

Guests, those invited from outside included, carry the mark {t:meeting.guest}, and you {t:meeting.you}. A muted microphone is marked beside the name ({t:meeting.muted}). If the connection breaks, it says {t:meeting.reconnecting} and Ponistra reconnects by itself; if that fails, it says {t:meeting.dropped}

## Limits

- If the browser allows neither the camera nor the microphone, you can join only once you allow them in the site's settings.
- Without a network you cannot join a meeting: {t:meeting.join} and {t:meeting.rejoin} are then turned off ({t:offline.needed}). A meeting you are already in is not cut off by it.
- If the browser does not play sound by itself, press {t:meeting.playAudio}.
- Moving to another screen needs permission to manage windows in the site's settings.

## Related

- [The camera's picture and sound in a meeting](help:meetings/camera)
- [Inviting to a meeting](help:meetings/inviting)
- [Guests](help:meetings/guests)
- [Recording a meeting](help:meetings/recording)
- [Events](help:calendar/events)
- [Conversations](help:chat/overview)
