import { Room, RoomEvent, Track, type Participant, type RemoteTrack } from 'livekit-client';
import { Mic, MicOff, MonitorUp, PhoneOff, Volume2 } from 'lucide-react';
import { useEffect, useReducer, useRef, useState } from 'react';
import { postJson } from './api';
import { keptDevice } from './callChoices';
import type { Joining } from './guest';
import { useI18n } from './i18n';
import type { Shown } from './MeetingPage';
import { button, dangerButton, primaryButton } from './styles';
import { ROOM_VIDEO, SCREEN } from './videoQuality';

/** The machine's end of the help (ponistra-os `agent/API.md`, Seat → Remote help, The bridge):
    the help lasts while it is open, and nothing is shared without it. */
export function bridgeAddress(help: string): string {
  return `ws://127.0.0.1:8180/v1/seat/help/bridge?id=${encodeURIComponent(help)}`;
}

/** How long a refused screen is asked for again, each second: the machine's browser takes the
    policy that lets the page ask without a click within 2 to 8 seconds of the help allowed. */
const RETRYING = 15_000;

/** How long the help outlasts the people who called it: Ponistra ends it as the manager leaves,
    through the machine's link, which may be down just then; a manager back within it goes on. */
const ORPHANED = 10_000;

type Phase = 'joining' | 'asking' | 'refused' | 'sharing' | 'ended';

/** Whom a participant's identity names, the mark of the device after the dot left out. */
const person = (participant: Participant) => participant.identity.split('.', 1)[0];

function signalling(): string {
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/livekit`;
}

class Helping {
  room: Room | null = null;
  private bridge: WebSocket;
  private ended = false;
  private firstAsked = 0;
  private audio: HTMLElement[] = [];
  /** The people in the room as the help began (the manager), or the first to come after. */
  private callers = new Set<string>();
  private orphaned: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private meeting: string,
    help: string,
    private changed: (phase: Phase) => void,
    private redraw: () => void,
  ) {
    this.bridge = new WebSocket(bridgeAddress(help));
    this.bridge.onopen = () => void this.joined().catch(() => this.end());
    this.bridge.onmessage = (message) => this.heard(String(message.data));
    this.bridge.onclose = () => this.end();
  }

  private get open(): boolean {
    return !this.ended && this.bridge.readyState === WebSocket.OPEN;
  }

  private heard(text: string) {
    let given: { event?: string; message?: string };
    try {
      given = JSON.parse(text);
    } catch {
      return;
    }
    if (given.event === 'end') this.end();
    else if (given.event === 'error') console.error('remote help bridge:', given.message);
  }

  private async joined() {
    const { token } = await postJson<Joining>(`/api/meetings/${this.meeting}/join`);
    if (!this.open) return;
    const room = new Room({
      ...ROOM_VIDEO,
      audioCaptureDefaults: { deviceId: keptDevice('audioinput')?.ideal },
      audioOutput: { deviceId: keptDevice('audiooutput')?.ideal },
    });
    this.room = room;
    room.on(RoomEvent.Disconnected, () => this.end());
    room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
      if (track.kind === Track.Kind.Audio) {
        const element = track.attach();
        document.body.append(element);
        this.audio.push(element);
      }
    });
    room.on(RoomEvent.AudioPlaybackStatusChanged, this.redraw);
    room.on(RoomEvent.ParticipantConnected, (participant) => this.came(participant));
    room.on(RoomEvent.ParticipantDisconnected, () => this.watch());
    await room.connect(signalling(), token);
    if (!this.open) return this.end();
    const own = person(room.localParticipant);
    for (const participant of room.remoteParticipants.values())
      if (person(participant) !== own) this.callers.add(person(participant));
    this.watch();
    // Without a microphone the manager is still shown the screen.
    await room.localParticipant.setMicrophoneEnabled(true).catch(() => undefined);
    this.redraw();
    this.firstAsked = Date.now();
    await this.share();
  }

  /** Asks the browser for the screen, again each second while it refuses within RETRYING. */
  async share(): Promise<void> {
    const room = this.room;
    if (!room || !this.open) return;
    this.changed('asking');
    try {
      const shared = await room.localParticipant.setScreenShareEnabled(true, {
        ...SCREEN,
        audio: false,
      });
      if (!this.open) {
        await room.localParticipant.setScreenShareEnabled(false);
        return;
      }
      shared?.track?.mediaStreamTrack.addEventListener('ended', () => this.stopped());
      this.bridge.send(JSON.stringify({ cmd: 'sharing' }));
      this.changed('sharing');
    } catch (error) {
      if (!this.open) return;
      if ((error as Error).name !== 'NotAllowedError') {
        console.error('remote help: the screen could not be shared', error);
        this.changed('refused');
      } else if (Date.now() - this.firstAsked < RETRYING) {
        setTimeout(() => void this.share(), 1000);
      } else this.changed('refused');
    }
  }

  private came(participant: Participant) {
    const room = this.room;
    if (room && this.callers.size === 0 && person(participant) !== person(room.localParticipant))
      this.callers.add(person(participant));
    this.watch();
  }

  /** Ends the help once none of its callers has been in the room for ORPHANED. */
  private watch() {
    const room = this.room;
    if (!room || this.callers.size === 0) return;
    const there = [...room.remoteParticipants.values()].some((each) =>
      this.callers.has(person(each)),
    );
    if (there) {
      clearTimeout(this.orphaned);
      this.orphaned = undefined;
    } else this.orphaned ??= setTimeout(() => this.stopped(), ORPHANED);
  }

  /** The person stopped the share, or the help outlasted its callers. */
  stopped() {
    if (this.open) this.bridge.send(JSON.stringify({ cmd: 'stopped' }));
    this.end();
  }

  end() {
    if (this.ended) return;
    this.ended = true;
    clearTimeout(this.orphaned);
    this.changed('ended');
    if (this.bridge.readyState <= WebSocket.OPEN) this.bridge.close(1000);
    const room = this.room;
    if (room) {
      void room.localParticipant.setScreenShareEnabled(false).catch(() => undefined);
      void room.disconnect();
    }
    for (const element of this.audio) element.remove();
  }
}

/** A meeting opened on a workstation for its remote help: in at once, the camera off and the
    microphone on, the screen shared as soon as the browser lets the page ask for it. */
export default function HelpCall({ meeting, help }: { meeting: Shown; help: string }) {
  const { t } = useI18n();
  const [phase, setPhase] = useState<Phase>('joining');
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const helping = useRef<Helping | null>(null);
  useEffect(() => {
    // Begun a moment later, so that a mount the page takes back at once (React's strict mode)
    // never opens the bridge: its closing would end the help.
    let made: Helping | null = null;
    const begun = setTimeout(() => {
      made = new Helping(meeting.id, help, setPhase, redraw);
      helping.current = made;
    });
    return () => {
      clearTimeout(begun);
      made?.end();
    };
  }, [meeting.id, help]);
  const room = helping.current?.room;
  const local = room?.localParticipant;
  const status: Record<Phase, string> = {
    joining: t('meeting.help.joining'),
    asking: t('meeting.help.asking'),
    refused: t('meeting.help.refused'),
    sharing: t('meeting.help.sharing'),
    ended: t('meeting.help.ended'),
  };
  return (
    <div className="m-auto flex w-full max-w-md flex-col items-center gap-4 p-4 text-center">
      <h1 className="text-xl font-semibold">{meeting.title || t('meeting.untitled')}</h1>
      <p role="status">{status[phase]}</p>
      {phase !== 'ended' && (
        <div className="flex flex-wrap justify-center gap-2">
          {phase === 'refused' && (
            <button
              type="button"
              onClick={() => void helping.current?.share()}
              className={primaryButton}
            >
              <MonitorUp size={16} aria-hidden />
              {t('meeting.help.share')}
            </button>
          )}
          {room && !room.canPlaybackAudio && (
            <button type="button" onClick={() => void room.startAudio()} className={button}>
              <Volume2 size={16} aria-hidden />
              {t('meeting.playAudio')}
            </button>
          )}
          {local && (
            <button
              type="button"
              onClick={() =>
                void local.setMicrophoneEnabled(!local.isMicrophoneEnabled).then(redraw, redraw)
              }
              className={button}
            >
              {local.isMicrophoneEnabled ? (
                <Mic size={16} aria-hidden />
              ) : (
                <MicOff size={16} aria-hidden />
              )}
              {t(local.isMicrophoneEnabled ? 'meeting.micOff' : 'meeting.micOn')}
            </button>
          )}
          <button type="button" onClick={() => helping.current?.stopped()} className={dangerButton}>
            <PhoneOff size={16} aria-hidden />
            {t('meeting.help.stop')}
          </button>
        </div>
      )}
    </div>
  );
}
