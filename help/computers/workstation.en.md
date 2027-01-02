# The workstation

A Ponistra OS workstation signs you in to Ponistra and gives you a desktop with a taskbar and settings for the computer.

## How to use it

### Signing in

1. On the welcome screen, select {t:auth.signIn}. Enter your Ponistra account under {t:auth.email} and your Ponistra password under {t:auth.password}, then press {t:auth.signIn}.
2. If a QR code appears, scan it or open the displayed address on the device with your passkey. Check the workstation name and choose {t:auth.passkey}. After {t:seat.approved} return to the workstation and select {t:auth.signIn}. If your account offers {t:authenticator.code}, you can enter that code instead. Select {t:auth.back} to return to the password.
3. You are signed in to Ponistra. Select Ponistra on the taskbar to bring its window to the front or reopen it after closing it.

### Guest browsing

1. If the sign-in screen offers {t:seat.person.guest}, select it to open the browser without a password. Guests have no control over the workstation in Ponistra. Apps on the taskbar may ask you to sign in separately.
2. Select {t:auth.signOut} on the taskbar when you finish. The workstation clears the guest browser profile and downloaded files when the session ends, including after an automatic sign-out.

### The taskbar

1. After signing in, open {t:seat.settings} and choose {t:seat.page.taskbar}. Use the arrows in {t:seat.pins.pinned} to reorder up to 12 shortcuts. Changes are saved at once for your account on this computer.
2. Choose {t:seat.pins.pin} under {t:seat.pins.available}. You can also right-click an app in Applications to pin it, or right-click its shortcut and choose {t:seat.pins.unpin}. Ponistra and {t:rail.files} always stay pinned. An open window stays on the taskbar until closed.
3. {t:seat.pins.reset} restores the starting layout for this computer. The starting layout holds every module of Ponistra, each in a window of its own: Ponistra, {t:rail.files}, {t:rail.mail}, {t:rail.calendar}, {t:rail.chat} and {t:links.title}, {t:rail.projects} if you have a workspace and {t:rail.computers} if you manage a computer, with {t:seat.pins.browser} beside them. In {t:links.title}, choose {t:seat.pins.pin} from a link’s menu to pin its HTTPS address.
4. If you see “{t:seat.pins.changed}”, check the new order before you repeat the action.
5. Select your initials at the right of the taskbar for {t:seat.page.person}.

### Locking and signing out

1. On {t:seat.page.person} press {t:seat.person.lock} to lock the screen; closing the lid or pressing Super+L locks it too.
2. The lock opens with your Ponistra password. Someone else who signed in at this workstation before may open it with their own password and takes the screen over; your windows close.
3. {t:auth.signOut} closes your windows and brings back the sign-in screen.

### The workstation's settings

1. After you sign in, the workstation's settings ({t:seat.pages}) list {t:seat.page.network}, {t:seat.page.bluetooth}, {t:seat.page.display}, {t:seat.page.appearance}, {t:seat.page.taskbar}, {t:seat.page.windows}, {t:seat.page.sound}, {t:seat.page.power}, {t:seat.page.keyboard}, {t:seat.page.mouse}, {t:seat.page.printers}, {t:seat.page.files} and {t:seat.page.updates}.
2. Open {t:seat.settings} on the sign-in screen for {t:seat.page.bluetooth}, {t:seat.page.keyboard} and {t:seat.page.network}. Choose {t:auth.signIn} to return. After signing in, {t:seat.settings} on the taskbar opens all the workstation's settings.
3. {k:F1} or {t:help.title} opens the help of the page in front of you.

## How it works

Only the people the workstation's manager lists in Infra sign in at it. The workstation checks the password with Ponistra and keeps it hashed, so the lock opens without a network too. A second step applies to sign-in. Unlocking takes the password alone.

Each person has a browser and a folder of their own on the workstation, with their downloads. Nobody is signed in after the workstation starts, and the taskbar has no apps until someone signs in.

After 5 wrong passwords each next try waits, 1 second at first and twice as long each time, up to a minute. A right password clears the count.

Before the workstation is joined to Ponistra it asks for no sign-in, and its lock opens with the password of its local account.

## Limits

- {t:seat.pending} Confirm on the device that holds your passkey within two minutes. If you see “{t:error.seat_expired}”, enter the password again to request a fresh QR code.
- {t:seat.person.unreachable}: someone who never signed in at this workstation cannot sign in until Ponistra answers. Someone who did can still open the lock.
- {t:seat.unauthorised}: {t:seat.unauthorised.text}
- {t:seat.person.nobody} The page {t:seat.page.person} shows it while the workstation is not joined to Ponistra.
- The settings report a failure in a few words: {t:seat.error.refused}, {t:seat.error.unauthorised}, {t:seat.error.gone}, {t:seat.error.busy}, {t:seat.error.unavailable} or {t:seat.error.unexpected}. {t:seat.loading} shows while a page reads the workstation.
- The workstation remembers at most 32 people.

## Related

- [Remote help](help:computers/remote-help)
- [Wallpapers](help:computers/seat-appearance)
- [Mouse and touchpad](help:computers/seat-mouse)
- [Windows on the workstation](help:computers/seat-windows)
- [Network on the workstation](help:computers/seat-network)
- [Ponistra OS](help:computers/ponistra-os)
