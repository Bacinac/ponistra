# Remote help

Remote help lets a computer's manager see the screen of a workstation in a meeting, once the person at it allows it there and then.

## How to use it

### Asking to see the screen

1. On a workstation's page open {t:machine.page.system} and under {t:computers.help} press {t:computers.help.ask}. A meeting made for it opens beside the app.
2. The person at the workstation is asked there whether you may see the screen. Meanwhile the page shows {t:computers.help.asking} and the time left; {t:computers.help.cancel} withdraws the question.
3. Once they allow it, the meeting opens on their workstation and their screen fills the stage of your meeting. {t:meeting.join} brings you back to the meeting.
4. Leaving the meeting, or pressing {t:computers.help.end}, ends the help, and the workstation stops sharing its screen.

### At the workstation

1. A question names who asks to see the screen. Allow it or decline it.
2. Once allowed, the meeting comes in by itself. {t:meeting.help.stop} ends the help at any time.
3. Where the browser did not share the screen by itself, {t:meeting.help.share} asks for it again.

## How it works

The screen shows only once the person at the workstation allows it there and then, and only for as long as the meeting lasts. On the workstation the meeting comes in with the camera off and the microphone on, so that you can talk, and leaves as soon as either side ends the help. Once you have left the meeting and not come back within a few seconds, the workstation ends the help itself, also when its link to Ponistra is down just then. A question nobody answers ends after two minutes. Every request is a task of the account that asked, among the workstation's tasks.

## Limits

- Remote help reaches only a workstation connected to Ponistra with someone signed in on its screen: {t:computers.help.refused.nobody} {t:computers.help.refused.noSession}
- {t:computers.help.refused.another}
- Reloading the meeting on the workstation ends the help; it is asked for again.

## Related

- [The workstation](help:computers/workstation)
- [System of the computer](help:computers/machine-system)
