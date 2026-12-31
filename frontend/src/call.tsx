import { useMutation } from '@tanstack/react-query';
import {
  ConnectionState,
  createLocalAudioTrack,
  createLocalVideoTrack,
  DisconnectReason,
  type LocalAudioTrack,
  type LocalTrack,
  type LocalVideoTrack,
  type Participant,
  type RemoteParticipant,
  Room,
  RoomEvent,
  Track,
  type TrackPublication,
} from 'livekit-client';
import {
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  PhoneOff,
  Settings,
  Speaker,
  Users,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { useEffect, useEffectEvent, useReducer, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { postJson } from './api';
import { Conversation } from './chat';
import { type Talk, useMemberTalk } from './chatData';
import { useWide } from './split';
import { useI18n } from './i18n';
import type { MessageKey } from './i18n/hr';
import { AtDoor, type Guesting, type Joining } from './guest';
import { resound, Shaping, type ShapingState, soundOf, type CallChoices } from './camera';
import { CameraRoom, type CallRoom } from './cameraRoom';
import { LookItems, ShapingNotice } from './callChoices';
import { keepDevice, keptDevice, type Kind, type Look, useLook } from './callLook';
import { AddPeople, Rings } from './invite';
import { CopyLink } from './meeting';
import { hasScreens, isBeside, toNextScreen } from './meetingWindow';
import type { Shown } from './MeetingPage';
import { Menu, MenuChoices, MenuSub } from './menu';
import { useReachable } from './live';
import { initials } from './people';
import { Recordings } from './recording';
import { useRecording } from './recordingCall';
import { BoardChanges, StagedBoard } from './stage';
import { hideBoard, showBoard, useShowing, useStaged } from './staging';
import { OwnShare, ShareMenu, SharedTabs } from './screenSharing';
import { sharedAs, type Surface, useFloating } from './screenShare';
import { useHeldRelease } from './release';
import { errorMessage } from './tree';
import { CAMERA, ROOM_VIDEO, videoCodec } from './videoQuality';
import { Button, IconButton, Input, LinkButton, Wide } from './controls';
import { useFilePicker } from './upload';

type Stage = 'before' | 'inside' | 'left' | 'dropped';

const KINDS: { kind: Kind; label: MessageKey; icon: typeof Mic }[] = [
  { kind: 'videoinput', label: 'meeting.camera', icon: Video },
  { kind: 'audioinput', label: 'meeting.microphone', icon: Mic },
  { kind: 'audiooutput', label: 'meeting.speaker', icon: Speaker },
];

// Every change of the room that changes what is drawn.
const REDRAWN = [
  RoomEvent.ParticipantConnected,
  RoomEvent.ParticipantDisconnected,
  RoomEvent.TrackSubscribed,
  RoomEvent.TrackUnsubscribed,
  RoomEvent.TrackPublished,
  RoomEvent.TrackUnpublished,
  RoomEvent.ParticipantMetadataChanged,
  RoomEvent.ParticipantAttributesChanged,
  RoomEvent.TrackMuted,
  RoomEvent.TrackUnmuted,
  RoomEvent.LocalTrackPublished,
  RoomEvent.LocalTrackUnpublished,
  RoomEvent.ActiveSpeakersChanged,
  RoomEvent.ParticipantNameChanged,
  RoomEvent.ConnectionStateChanged,
  RoomEvent.AudioPlaybackStatusChanged,
  RoomEvent.ActiveDeviceChanged,
] as const;

interface Own {
  audio?: LocalAudioTrack;
  video?: LocalVideoTrack;
  /** Why the browser gave no camera or microphone, where it gave neither. */
  refused?: boolean;
  /** Why the browser gave no camera, as far as it says. */
  camera?: CameraLack;
}

type CameraLack = 'denied' | 'busy' | 'missing' | 'other';

function lackOf(error: unknown): CameraLack {
  const name = error instanceof DOMException || error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotReadableError' || name === 'AbortError') return 'busy';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'missing';
  return 'other';
}

function signalling(): string {
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/livekit`;
}

/** The camera and the microphone the browser gives, each where it gives it, those this device
    used last where it still has them. */
async function taken(choices: CallChoices): Promise<Own> {
  const [audio, video] = await Promise.allSettled([
    createLocalAudioTrack({ ...soundOf(choices), deviceId: keptDevice('audioinput') }),
    createLocalVideoTrack({
      resolution: CAMERA,
      deviceId: keptDevice('videoinput'),
    }),
  ]);
  return {
    audio: audio.status === 'fulfilled' ? audio.value : undefined,
    video: video.status === 'fulfilled' ? video.value : undefined,
    refused: audio.status === 'rejected' && video.status === 'rejected',
    camera: video.status === 'rejected' ? lackOf(video.reason) : undefined,
  };
}

export default function Call({
  meeting,
  make,
  guest,
  onInside,
}: {
  meeting: Shown;
  /** Makes a meeting made now as it is first used. */
  make?: () => Promise<Shown>;
  /** Someone outside the installation, who comes in as a guest. */
  guest?: Guesting;
  onInside: (inside: boolean) => void;
}) {
  const ready = async () => (make ? make() : meeting);
  const [own, setOwn] = useState<Own | null>(null);
  const [room, setRoom] = useState<CallRoom | null>(null);
  const [stage, setStage] = useState<Stage>('before');
  const look = useLook(!!guest);
  const [notice, setNotice] = useState<ShapingState>({ error: null });
  const [shaping] = useState(() => new Shaping(look.choices, look.own, setNotice, !guest));
  const chosen = JSON.stringify(look.choices);
  useEffect(() => {
    if (room?.cameras) {
      void room.cameras
        .update(room.cameras.track, JSON.parse(chosen), look.own, !!look.server)
        .catch((error: Error) => setNotice({ error }));
    } else shaping.choose(JSON.parse(chosen), look.own, look.server);
  }, [shaping, chosen, look.own, look.server, room]);

  // The browser processes the sound of a microphone as it is taken, so a changed choice takes it
  // anew; one turned on later in the call is taken with the choice as it is then.
  const sound = soundOf(look.choices);
  const heard = JSON.stringify(sound);
  const lastHeard = useRef(heard);
  useEffect(() => {
    if (lastHeard.current === heard) return;
    lastHeard.current = heard;
    const given: CallChoices = { ...JSON.parse(chosen) };
    const microphone = room
      ? (room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track as
          LocalAudioTrack | undefined)
      : own?.audio;
    if (microphone) void resound(microphone, given).catch((error: Error) => setNotice({ error }));
  });

  const takeFirst = useEffectEvent(() => taken(look.choices));
  const release = useEffectEvent(() => {
    own?.audio?.stop();
    own?.video?.stop();
  });
  useEffect(() => {
    let live = true;
    void takeFirst().then((found) => {
      if (live) setOwn(found);
      else {
        found.audio?.stop();
        found.video?.stop();
      }
    });
    return () => {
      live = false;
      release();
    };
  }, []);

  useEffect(() => onInside(stage === 'inside'), [stage, onInside]);

  const join = useMutation({
    mutationFn: async () => {
      const { id } = await ready();
      const { token, camera } = guest
        ? await guest.enter()
        : await postJson<Joining>(`/api/meetings/${id}/join`);
      // What was turned off before joining is turned on later as a new track of the device chosen.
      if (!camera && own?.video && !own.video.isMuted) await shaping.prepare(own.video);
      const made: CallRoom = new Room({
        ...ROOM_VIDEO,
        publishDefaults: { ...ROOM_VIDEO.publishDefaults, videoCodec: await videoCodec() },
        audioCaptureDefaults: { deviceId: await own?.audio?.getDeviceId(false), ...sound },
        audioOutput: { deviceId: keptDevice('audiooutput')?.ideal },
        videoCaptureDefaults: {
          deviceId: await own?.video?.getDeviceId(false),
          resolution: CAMERA,
        },
      });
      made.on(RoomEvent.Disconnected, (reason) => {
        setStage(reason === DisconnectReason.CLIENT_INITIATED ? 'left' : 'dropped');
        setRoom(null);
      });
      try {
        await made.connect(signalling(), token, { autoSubscribe: !camera });
        if (camera) {
          made.cameras = new CameraRoom(shaping);
          await made.cameras.connect(made, signalling(), camera);
        }
        for (const track of [own?.audio, own?.video]) {
          if (!track) continue;
          if (track.isMuted) track.stop();
          else if (made.cameras && track === own?.video)
            await made.cameras.update(track, look.choices, look.own, !!look.server);
          else await made.localParticipant.publishTrack(track);
        }
      } catch (error) {
        await made.disconnect();
        throw error;
      }
      return made;
    },
    onSuccess: (made) => {
      setRoom(made);
      setStage('inside');
    },
  });

  useEffect(() => () => void room?.disconnect(), [room]);
  useHeldRelease(room !== null);

  // A ring answered on another page lands here to be in the meeting at once; the mark is taken
  // off so that neither a reload nor the way back joins again.
  const location = useLocation();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const picked = useRef(false);
  useEffect(() => {
    if (!search.has('answered') || !own || picked.current) return;
    picked.current = true;
    void navigate(location.pathname, { replace: true });
    join.mutate();
  }, [location, search, own, join, navigate]);

  if (stage === 'inside' && room)
    return guest ? (
      <Inside
        meeting={meeting}
        room={room}
        talk={guest.talk}
        guest
        guestKey={guest.key}
        look={look}
        shaping={shaping}
        notice={notice}
        onFailed={(error) => setNotice({ error })}
      />
    ) : (
      <MemberInside
        meeting={meeting}
        room={room}
        look={look}
        shaping={shaping}
        notice={notice}
        onFailed={(error) => setNotice({ error })}
      />
    );
  if (stage === 'left' || stage === 'dropped') {
    return (
      <Outside
        meeting={meeting.id}
        dropped={stage === 'dropped'}
        guest={!!guest}
        onJoin={async () => {
          look.processOn?.();
          const again = await taken(look.choices);
          setOwn(again);
          setStage('before');
        }}
      />
    );
  }
  return (
    <Before
      meeting={meeting}
      ready={ready}
      guest={guest}
      own={own}
      onOwn={setOwn}
      look={look}
      shaping={shaping}
      notice={notice}
      onFailed={(error) => setNotice({ error })}
      joining={join.isPending}
      failed={join.error}
      onJoin={() => join.mutate()}
      onCancel={() => {
        guest?.cancel();
        join.reset();
      }}
    />
  );
}

function Before({
  meeting,
  ready,
  guest,
  own,
  onOwn,
  look,
  shaping,
  notice,
  onFailed,
  joining,
  failed,
  onJoin,
  onCancel,
}: {
  meeting: Shown;
  ready: () => Promise<Shown>;
  guest?: Guesting;
  own: Own | null;
  onOwn: (own: Own) => void;
  look: Look;
  shaping: Shaping;
  notice: ShapingState;
  onFailed: (error: Error) => void;
  joining: boolean;
  failed: Error | null;
  onJoin: () => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const back = useBack();
  const reachable = useReachable();
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const toggle = async (track: LocalAudioTrack | LocalVideoTrack | undefined) => {
    if (!track) return;
    await (track.isMuted ? track.unmute() : track.mute());
    redraw();
  };
  const choose = async (kind: Kind, device: string) => {
    const track = kind === 'videoinput' ? own?.video : kind === 'audioinput' ? own?.audio : null;
    await track?.setDeviceId(device);
    keepDevice(kind, device);
    if (own) onOwn({ ...own });
  };
  useEffect(() => shaping.follow(own?.video), [shaping, own?.video]);
  return (
    <div className="m-auto flex w-full max-w-xl flex-col gap-4 p-4">
      <h1 className="text-xl font-semibold">{meeting.title || t('meeting.untitled')}</h1>
      <div className="relative aspect-video overflow-hidden rounded-lg bg-panel">
        {own?.video && !own.video.isMuted ? (
          <TrackView track={own.video} mirrored />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-muted">
            {own
              ? t(own.video ? 'meeting.cameraIsOff' : `meeting.noCamera.${own.camera ?? 'other'}`)
              : t('tree.loading')}
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 flex justify-center gap-2 p-3">
          <Switch
            on={!!own?.audio && !own.audio.isMuted}
            disabled={!own?.audio}
            onClick={() => void toggle(own?.audio)}
            onIcon={Mic}
            offIcon={MicOff}
            onLabel="meeting.micOff"
            offLabel="meeting.micOn"
          />
          <Switch
            on={!!own?.video && !own.video.isMuted}
            disabled={!own?.video}
            onClick={() => void toggle(own?.video)}
            onIcon={Video}
            offIcon={VideoOff}
            onLabel="meeting.cameraOff"
            offLabel="meeting.cameraOn"
          />
          {own && (
            <Devices
              timing={notice.timing}
              video={own.video}
              active={(kind) =>
                kind === 'videoinput'
                  ? own.video?.mediaStreamTrack.getSettings().deviceId
                  : kind === 'audioinput'
                    ? own.audio?.mediaStreamTrack.getSettings().deviceId
                    : undefined
              }
              onChoose={(kind, device) => void choose(kind, device)}
              speakers={false}
              look={look}
              onFailed={onFailed}
            />
          )}
        </div>
      </div>
      <ShapingNotice state={notice} onRetry={() => shaping.retry()} />
      {own?.refused && <p className="text-sm text-danger">{t('meeting.refused')}</p>}
      {guest ? (
        <label className="flex flex-col gap-1 text-sm">
          {t('meeting.yourName')}
          <Input
            value={guest.name}
            onChange={(event) => guest.onName(event.target.value)}
            maxLength={200}
            autoComplete="name"
            disabled={joining}
          />
        </label>
      ) : (
        <>
          <p className="text-sm text-muted">
            {meeting.present.length
              ? `${t('meeting.present')}: ${meeting.present.join(', ')}`
              : t('meeting.nobody')}
          </p>
          <AtDoor meeting={meeting.id} />
          {!meeting.planned && <Rings meeting={meeting.id} />}
          {meeting.id && <Recordings meeting={meeting.id} />}
        </>
      )}
      {guest?.waiting && <p role="status">{t('meeting.waiting')}</p>}
      {failed && (
        <p className="text-sm text-danger">
          {t('meeting.failed')}: {errorMessage(failed, t)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {guest?.waiting ? (
          <Button onClick={onCancel}>{t('tree.cancel')}</Button>
        ) : (
          <Button
            onClick={onJoin}
            disabled={!own || joining || (!!guest && !guest.name.trim()) || !reachable}
            title={reachable ? undefined : t('offline.needed')}
            tone="primary"
          >
            <Video size={16} aria-hidden />
            {t('meeting.join')}
          </Button>
        )}
        {guest ? (
          <LinkButton onClick={guest.signIn} className="ml-auto text-sm">
            {t('meeting.signIn')}
          </LinkButton>
        ) : (
          <>
            {meeting.planned ? (
              <CopyLink link={meeting.link} />
            ) : (
              <AddPeople meeting={meeting} ready={ready} />
            )}
            <Button onClick={back} className="ml-auto">
              {t('meeting.back')}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** Back to the page the meeting was opened from, or to Today where it was opened by its link; a
    meeting's own window closes, the app it was opened from beside it. */
function useBack(): () => void {
  const navigate = useNavigate();
  return () => {
    if (isBeside()) window.close();
    else if ((window.history.state?.idx ?? 0) > 0) void navigate(-1);
    else void navigate('/');
  };
}

function Outside({
  meeting,
  dropped,
  guest,
  onJoin,
}: {
  meeting: string;
  dropped: boolean;
  guest: boolean;
  onJoin: () => Promise<void>;
}) {
  const { t } = useI18n();
  const back = useBack();
  const reachable = useReachable();
  return (
    <div className="m-auto flex max-w-md flex-col items-center gap-4 p-4 text-center">
      <p className={dropped ? 'text-danger' : ''}>
        {t(dropped ? 'meeting.dropped' : 'meeting.left')}
      </p>
      <div className="flex gap-2">
        <Button
          onClick={() => void onJoin()}
          disabled={!reachable}
          title={reachable ? undefined : t('offline.needed')}
          tone="primary"
        >
          {t('meeting.rejoin')}
        </Button>
        {!guest && <Button onClick={back}>{t('meeting.back')}</Button>}
      </div>
      {!guest && <Recordings meeting={meeting} />}
    </div>
  );
}

/** A member's call, whose conversation they follow through the live channel, which a guest's
    page never opens. */
function MemberInside({
  meeting,
  room,
  ...shaped
}: {
  meeting: Shown;
  room: CallRoom;
  look: Look;
  shaping: Shaping;
  notice: ShapingState;
  onFailed: (error: Error) => void;
}) {
  const talk = useMemberTalk(meeting.conversation);
  return <Inside meeting={meeting} room={room} talk={talk} guest={false} {...shaped} />;
}

function Inside({
  meeting,
  room,
  talk,
  guest,
  guestKey,
  look,
  shaping,
  notice,
  onFailed,
}: {
  meeting: Shown;
  room: CallRoom;
  talk: Talk;
  guest: boolean;
  guestKey?: string | null;
  look: Look;
  shaping: Shaping;
  notice: ShapingState;
  onFailed: (error: Error) => void;
}) {
  const { t } = useI18n();
  const wide = useWide();
  const recording = useRecording(room, meeting.id, guest ? (guestKey ?? null) : undefined);
  const [talking, setTalking] = useState(false);
  const [tabbing, setTabbing] = useState(false);
  const [tabsBlocked, setTabsBlocked] = useState(false);
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    const redrawn = () => redraw();
    for (const event of REDRAWN) room.on(event, redrawn);
    for (const event of REDRAWN) room.cameras?.room.on(event, redrawn);
    return () => {
      for (const event of REDRAWN) room.off(event, redrawn);
      for (const event of REDRAWN) room.cameras?.room.off(event, redrawn);
    };
  }, [room]);

  const local = room.localParticipant;
  const camera =
    room.cameras?.track ??
    (local.getTrackPublication(Track.Source.Camera)?.track as LocalVideoTrack | undefined);
  useEffect(() => {
    if (!room.cameras) shaping.follow(camera);
  }, [shaping, camera, room]);
  const gallery = room.remoteParticipants.get('gallery');
  const failedCamera = gallery?.attributes[`failed-${local.identity}`];
  const processorFailed =
    room.cameras &&
    (!gallery ||
      (!!failedCamera &&
        failedCamera ===
          room.cameras.room.localParticipant.getTrackPublication(Track.Source.Camera)?.trackSid));
  const everyone: Participant[] = [local, ...room.remoteParticipants.values()].filter(
    (p) => p.identity !== 'gallery',
  );
  useEffect(() => {
    if (!room.cameras) return;
    for (const person of room.remoteParticipants.values()) {
      if (person === gallery) continue;
      for (const pub of person.trackPublications.values()) {
        if (!pub.isDesired) pub.setSubscribed(true);
      }
    }
  });
  const sharing = everyone.find((each) => each.isScreenShareEnabled);
  const shared = sharing?.getTrackPublication(Track.Source.ScreenShare);
  const switched = (enable: Promise<unknown>) =>
    void enable.catch((error: Error) => {
      if (error.name !== 'NotAllowedError') throw error;
    });
  const switchCamera = async () => {
    if (camera) {
      if (room.cameras) await room.cameras.update(undefined, look.choices, look.own, !!look.server);
      else await local.unpublishTrack(camera, true);
      return;
    }
    const video = await createLocalVideoTrack({
      resolution: CAMERA,
      deviceId: keptDevice('videoinput'),
    });
    try {
      if (room.cameras) await room.cameras.update(video, look.choices, look.own, !!look.server);
      else {
        await shaping.prepare(video);
        await local.publishTrack(video);
      }
    } catch (error) {
      video.stop();
      throw error;
    }
  };
  const canShare = !!navigator.mediaDevices?.getDisplayMedia;
  const floating = useFloating(local.isScreenShareEnabled);
  const shareAs = (surface: Surface) =>
    switched(local.setScreenShareEnabled(true, sharedAs(surface)).then(() => floating.open()));
  const stopSharing = () => switched(local.setScreenShareEnabled(false));
  const ownShare = sharing === local;
  const staged = useStaged(room);
  const mine = !guest && !!staged && `${staged.user}` === local.identity.split('.')[0];
  useShowing(meeting.id, mine);
  const staging = useMutation({
    mutationFn: (board: string | null) => {
      if (board === null) return hideBoard(meeting.id);
      if (local.isScreenShareEnabled) stopSharing();
      return showBoard(meeting.id, board);
    },
  });
  const presented = !!staged || (!!shared && !ownShare);
  const tabsShown = () => {
    setTabbing(true);
    setTalking(false);
  };
  const moving = useMutation({ mutationFn: toNextScreen });

  return (
    <>
      <header className="flex items-center gap-3 border-b border-line px-4 py-2">
        <h1 className="min-w-0 flex-1 truncate font-semibold">
          {meeting.title || t('meeting.untitled')}
        </h1>
        {recording.mark}
        <span className="flex items-center gap-1 text-sm text-muted" title={t('meeting.people')}>
          <Users size={16} aria-hidden />
          {everyone.length}
        </span>
        {hasScreens() && (
          <IconButton label={t('meeting.nextScreen')} onClick={() => moving.mutate()}>
            <Monitor size={18} aria-hidden />
          </IconButton>
        )}
        {!guest &&
          (meeting.planned ? <CopyLink link={meeting.link} /> : <AddPeople meeting={meeting} />)}
      </header>
      {recording.question}
      {processorFailed ? (
        <div
          role="alert"
          className="flex items-center gap-2 bg-panel px-4 py-1 text-sm text-danger"
        >
          {t('meeting.shapingFailed')}
          {gallery && (
            <Button
              onClick={() =>
                void room.cameras
                  ?.update(camera, look.choices, look.own, !!look.server, true)
                  .catch(onFailed)
              }
            >
              {t('meeting.retry')}
            </Button>
          )}
        </div>
      ) : (
        <ShapingNotice
          state={notice}
          onRetry={() =>
            room.cameras
              ? void room.cameras
                  .update(camera, look.choices, look.own, !!look.server, true)
                  .catch(onFailed)
              : shaping.retry()
          }
        />
      )}
      {staging.error && (
        <p role="alert" className="bg-panel px-4 py-1 text-sm text-danger">
          {errorMessage(staging.error, t)}
        </p>
      )}
      {moving.error && (
        <p role="alert" className="bg-panel px-4 py-1 text-sm text-danger">
          {moving.error.name === 'NotAllowedError'
            ? t('meeting.screenRefused')
            : errorMessage(moving.error, t)}
        </p>
      )}
      {!guest && (
        <div className="flex flex-col gap-2 border-b border-line px-4 py-2 empty:hidden">
          <AtDoor meeting={meeting.id} />
          {!meeting.planned && <Rings meeting={meeting.id} />}
        </div>
      )}
      {room.state === ConnectionState.Reconnecting && (
        <p className="bg-panel px-4 py-1 text-sm text-danger">{t('meeting.reconnecting')}</p>
      )}
      {!room.canPlaybackAudio && (
        <div className="flex justify-center p-2">
          <Button onClick={() => void room.startAudio()} tone="primary">
            <Volume2 size={16} aria-hidden />
            {t('meeting.playAudio')}
          </Button>
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        <main
          className={`${(talking || tabbing) && !wide ? 'hidden' : 'flex'} min-h-0 min-w-0 flex-1 gap-2 p-2 ${presented && wide ? 'flex-row' : 'flex-col'}`}
        >
          {staged ? (
            <section
              aria-label={staged.title}
              className="relative min-h-0 flex-[3] overflow-hidden rounded-lg bg-panel"
            >
              <StagedBoard
                meeting={meeting.id}
                guestKey={guest ? guestKey : undefined}
                board={staged}
              />
              <Label name={staged.by ? `${staged.title} · ${staged.by}` : staged.title} />
            </section>
          ) : (
            shared?.track &&
            !ownShare && (
              <div className="relative min-h-0 flex-[3] overflow-hidden rounded-lg bg-panel">
                <TrackView track={shared.track} contained />
                <Label name={sharing ? named(sharing, t) : ''} />
              </div>
            )
          )}
          {mine && <BoardChanges meeting={meeting.id} />}
          {!(meeting.help && presented) && (
            <Tiles
              gallery={gallery}
              everyone={everyone}
              beside={presented}
              wide={wide}
              speakers={room.activeSpeakers}
            />
          )}
          {shared?.track && ownShare && (
            <OwnShare
              track={shared.track as LocalTrack}
              floating={floating}
              onFloat={() => void floating.open()}
              onStop={stopSharing}
            />
          )}
        </main>
        {talking && (
          <aside
            aria-label={t('chat.messages')}
            className="flex min-h-0 w-full flex-col px-3 pb-2 md:w-80 md:border-l md:border-line"
          >
            <Conversation talk={talk} />
          </aside>
        )}
        {tabbing && !talking && (
          <aside className="flex min-h-0 w-full flex-col px-3 pb-2 md:w-80 md:border-l md:border-line">
            <SharedTabs
              meeting={meeting}
              blocked={tabsBlocked}
              onBlocked={setTabsBlocked}
              staged={staged?.id ?? null}
              onBoard={(board) => staging.mutate(board)}
              onClose={() => setTabbing(false)}
            />
          </aside>
        )}
      </div>
      {[...room.remoteParticipants.values()].map((each) => {
        const microphone = each.getTrackPublication(Track.Source.Microphone);
        return microphone?.track ? <Sound key={each.identity} publication={microphone} /> : null;
      })}
      <footer className="flex flex-wrap items-center justify-center gap-2 border-t border-line p-3">
        <Switch
          on={local.isMicrophoneEnabled}
          onClick={() =>
            switched(local.setMicrophoneEnabled(!local.isMicrophoneEnabled, soundOf(look.choices)))
          }
          onIcon={Mic}
          offIcon={MicOff}
          onLabel="meeting.micOff"
          offLabel="meeting.micOn"
        />
        <Switch
          on={room.cameras ? !!camera : local.isCameraEnabled}
          onClick={() => void switchCamera().catch(onFailed)}
          onIcon={Video}
          offIcon={VideoOff}
          onLabel="meeting.cameraOff"
          offLabel="meeting.cameraOn"
        />
        {(canShare || !guest) && (
          <ShareMenu
            meeting={guest ? undefined : meeting}
            sharing={local.isScreenShareEnabled || mine}
            taken={(!!staged && !mine) || (!!sharing && !ownShare)}
            staged={staged?.id ?? null}
            onShare={canShare ? shareAs : undefined}
            onBoard={guest ? undefined : (board) => staging.mutate(board)}
            onStop={mine ? () => staging.mutate(null) : stopSharing}
            onBlocked={() => {
              setTabsBlocked(true);
              tabsShown();
            }}
            onTabs={tabsShown}
          />
        )}
        <Messages
          unread={talk.unread}
          talking={talking}
          onTalking={() => {
            setTalking(!talking);
            setTabbing(false);
          }}
        />
        <Devices
          timing={notice.timing}
          video={camera}
          active={(kind) =>
            (kind === 'videoinput' && room.cameras ? room.cameras.room : room).getActiveDevice(kind)
          }
          onChoose={(kind, device) => {
            keepDevice(kind, device);
            void (
              kind === 'videoinput' && room.cameras ? room.cameras.room : room
            ).switchActiveDevice(kind, device);
          }}
          speakers
          look={look}
          onFailed={onFailed}
        />
        {recording.control}
        <Button onClick={() => void room.disconnect()} tone="danger">
          <PhoneOff size={16} aria-hidden />
          {t('meeting.leave')}
        </Button>
      </footer>
    </>
  );
}

function Messages({
  unread,
  talking,
  onTalking,
}: {
  unread: number;
  talking: boolean;
  onTalking: () => void;
}) {
  const { t, formatNumber } = useI18n();
  return (
    <Button
      onClick={onTalking}
      aria-pressed={talking}
      className="relative"
      tone={talking ? 'primary' : 'plain'}
    >
      <MessageSquare size={16} aria-hidden />
      <span className="sr-only sm:not-sr-only">{t('chat.messages')}</span>
      {unread > 0 && !talking && (
        <span
          aria-label={t('chat.unread')}
          className="absolute -top-1.5 -right-1.5 min-w-4 rounded-full bg-accent px-1 text-center text-xs leading-4 font-semibold text-on-accent tabular-nums"
        >
          {formatNumber(unread)}
        </span>
      )}
    </Button>
  );
}

function isGuest(participant: Participant): boolean {
  return !!participant.metadata && JSON.parse(participant.metadata).guest === true;
}

function named(participant: Participant, t: (key: MessageKey) => string): string {
  const name = participant.name || participant.identity;
  if (participant.isLocal) return `${name} (${t('meeting.you')})`;
  return isGuest(participant) ? `${name} (${t('meeting.guest')})` : name;
}

function Tiles({
  gallery,
  everyone,
  beside,
  wide,
  speakers,
}: {
  gallery?: RemoteParticipant;
  everyone: Participant[];
  beside: boolean;
  wide: boolean;
  speakers: Participant[];
}) {
  const { t } = useI18n();
  const grid = gallery?.getTrackPublicationByName('grid');
  const speaking = speakers[0]?.identity;
  const [focus, setFocus] = useState<string>();
  const [showing, setShowing] = useState<string>();
  useEffect(() => {
    if (!grid || !speaking) return;
    const timer = setTimeout(() => setFocus(speaking), 450);
    return () => clearTimeout(timer);
  }, [grid, speaking]);
  const requested = grid && focus ? gallery?.getTrackPublicationByName(focus) : undefined;
  useEffect(() => {
    if (!gallery) return;
    for (const pub of gallery.videoTrackPublications.values()) {
      const wanted =
        !grid || pub === grid || pub === requested || (!!requested && pub.trackName === showing);
      if (pub.isDesired !== wanted) pub.setSubscribed(wanted);
    }
  });
  if (grid && gallery) {
    const large = requested && everyone.find((person) => person.identity === showing);
    const portrait = large && gallery.getTrackPublicationByName(large.identity)?.track;
    const order: string[] = gallery.metadata ? JSON.parse(gallery.metadata) : [];
    const columns = Math.ceil(Math.sqrt(order.length));
    const rows = Math.ceil(order.length / columns);
    return (
      <div
        className={
          beside && wide
            ? 'flex w-64 shrink-0 flex-col gap-2'
            : 'flex min-h-0 min-w-0 flex-1 flex-col gap-2'
        }
      >
        {(portrait || requested?.track) && (
          <div className="relative min-h-0 flex-[2] overflow-hidden rounded-lg bg-panel">
            {[...new Set([showing, focus])].map((identity) => {
              const video = identity && gallery.getTrackPublicationByName(identity)?.track;
              if (!video) return null;
              return (
                <div
                  key={identity}
                  className={`absolute inset-0 ${identity === showing ? '' : 'opacity-0'}`}
                >
                  <TrackView
                    contained
                    track={video}
                    onPlaying={() => {
                      if (identity === focus) setShowing(identity);
                    }}
                  />
                </div>
              );
            })}
            {large && <Label name={named(large, t)} muted={!large.isMicrophoneEnabled} />}
          </div>
        )}
        <div className="flex min-h-0 flex-1 items-center justify-center [container-type:size]">
          <div className="relative aspect-video w-[min(100%,177.777cqh)] overflow-hidden rounded-lg bg-panel">
            {grid.track && <TrackView contained track={grid.track} />}
            {order.map((identity, i) => {
              const person = everyone.find((each) => each.identity === identity);
              if (!person) return null;
              const name = named(person, t);
              return (
                <div
                  key={identity}
                  role="group"
                  aria-label={name}
                  className={`absolute overflow-hidden ${speakers.includes(person) ? 'ring-2 ring-inset ring-accent' : ''}`}
                  style={{
                    left: `${((i % columns) * 100) / columns}%`,
                    top: `${(Math.floor(i / columns) * 100) / rows}%`,
                    width: `${100 / columns}%`,
                    height: `${100 / rows}%`,
                  }}
                >
                  <Label name={name} muted={!person.isMicrophoneEnabled} />
                </div>
              );
            })}
          </div>
        </div>
        {everyone
          .filter((p) => !order.includes(p.identity))
          .map((p) => (
            <span
              key={p.identity}
              className={speakers.includes(p) ? 'font-semibold text-accent' : 'text-muted'}
            >
              {named(p, t)}
            </span>
          ))}
      </div>
    );
  }
  const count = everyone.length;
  const columns = beside
    ? 1
    : wide
      ? count <= 1
        ? 1
        : count <= 4
          ? 2
          : count <= 9
            ? 3
            : 4
      : count <= 2
        ? 1
        : 2;
  const layout = beside
    ? wide
      ? 'flex w-56 shrink-0 flex-col gap-2 overflow-y-auto'
      : 'flex h-28 shrink-0 gap-2'
    : 'grid min-h-0 flex-1 auto-rows-fr gap-2';
  const Holder = beside && !wide ? Wide : 'div';
  return (
    <Holder
      className={layout}
      style={beside ? undefined : { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {everyone.map((participant) => {
        const camera =
          gallery?.getTrackPublicationByName(participant.identity) ??
          participant.getTrackPublication(Track.Source.Camera);
        const seen = camera?.track && !camera.isMuted ? camera.track : undefined;
        const name = named(participant, t);
        return (
          <div
            key={participant.identity}
            role="group"
            aria-label={name}
            className={`relative min-h-0 overflow-hidden rounded-lg bg-panel ${
              beside ? 'aspect-video shrink-0' : ''
            } ${speakers.includes(participant) ? 'ring-2 ring-accent' : ''}`}
          >
            {seen ? (
              <TrackView track={seen} mirrored={participant.isLocal} />
            ) : (
              <div className="flex h-full min-h-20 items-center justify-center">
                <span className="flex size-16 items-center justify-center rounded-full bg-selected text-xl font-semibold text-accent">
                  {initials(participant.name || participant.identity) || '?'}
                </span>
              </div>
            )}
            <Label name={name} muted={!participant.isMicrophoneEnabled} />
          </div>
        );
      })}
    </Holder>
  );
}

function Label({ name, muted }: { name: string; muted?: boolean }) {
  const { t } = useI18n();
  return (
    <span className="absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1 rounded bg-surface/80 px-2 py-0.5 text-xs text-ink">
      {muted && <MicOff size={12} aria-label={t('meeting.muted')} />}
      <span className="truncate">{name}</span>
    </span>
  );
}

function TrackView({
  track,
  mirrored,
  contained,
  onPlaying,
}: {
  track: Track;
  mirrored?: boolean;
  contained?: boolean;
  onPlaying?: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track]);
  return (
    <video
      ref={ref}
      onPlaying={onPlaying}
      muted
      playsInline
      className={`size-full ${contained ? 'object-contain' : 'object-cover'} ${
        mirrored ? '-scale-x-100' : ''
      }`}
    />
  );
}

function Sound({ publication }: { publication: TrackPublication }) {
  const ref = useRef<HTMLAudioElement>(null);
  const track = publication.track;
  useEffect(() => {
    const element = ref.current;
    if (!element || !track) return;
    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track]);
  return <audio ref={ref} />;
}

function Switch({
  on,
  disabled,
  onClick,
  onIcon: OnIcon,
  offIcon: OffIcon,
  onLabel,
  offLabel,
}: {
  on: boolean;
  disabled?: boolean;
  onClick: () => void;
  onIcon: typeof Mic;
  offIcon: typeof Mic;
  onLabel: MessageKey;
  offLabel: MessageKey;
}) {
  const { t } = useI18n();
  return (
    <Button
      onClick={onClick}
      disabled={disabled}
      aria-label={t(on ? onLabel : offLabel)}
      title={t(on ? onLabel : offLabel)}
      tone={on ? 'plain' : 'danger'}
      className={on ? 'bg-surface' : undefined}
    >
      {on ? <OnIcon size={16} aria-hidden /> : <OffIcon size={16} aria-hidden />}
    </Button>
  );
}

/** The devices to choose from. A browser names them only once the page may use them, so the
    menu waits for the own tracks and is left out while none is named. */
function Devices({
  timing,
  video,
  active,
  onChoose,
  speakers,
  look,
  onFailed,
}: {
  timing?: ShapingState['timing'];
  video?: LocalVideoTrack;
  active: (kind: Kind) => string | undefined;
  onChoose: (kind: Kind, device: string) => void;
  speakers: boolean;
  look: Look;
  onFailed: (error: Error) => void;
}) {
  const { t } = useI18n();
  const picker = useFilePicker(([file]) => void look.keepOwn(file).catch(onFailed), {
    accept: 'image/png,image/jpeg,image/webp,image/gif,image/avif',
    multiple: false,
  });
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    const read = () =>
      void navigator.mediaDevices
        .enumerateDevices()
        .then((found) => setDevices(found.filter((each) => each.deviceId)));
    read();
    navigator.mediaDevices.addEventListener('devicechange', read);
    return () => navigator.mediaDevices.removeEventListener('devicechange', read);
  }, []);
  const kinds = KINDS.filter(
    ({ kind }) =>
      (kind !== 'audiooutput' || speakers) && devices.some((each) => each.kind === kind),
  );
  if (kinds.length === 0) return null;
  return (
    <>
      {picker.element}
      <Menu
        align="start"
        trigger={
          <IconButton label={t('meeting.devices')} className="bg-surface">
            <Settings size={18} aria-hidden />
          </IconButton>
        }
      >
        {kinds.map(({ kind, label, icon }) => (
          <MenuSub key={kind} icon={icon} label={t(label)}>
            <MenuChoices
              value={active(kind) ?? 'default'}
              choices={devices
                .filter((each) => each.kind === kind)
                .map((each, index) => ({
                  value: each.deviceId,
                  label: each.label || `${t(label)} ${index + 1}`,
                }))}
              onChange={(device) => onChoose(kind, device)}
            />
          </MenuSub>
        ))}
        <LookItems timing={timing} video={video} look={look} onPick={picker.open} />
      </Menu>
    </>
  );
}
