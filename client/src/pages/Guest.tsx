import { useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { EV, type ErrorCode, type PartyState } from '@yt-jam/shared';
import Icon from '../components/Icon';
import Jukebox from '../components/Jukebox';
import NowPlaying from '../components/NowPlaying';
import Transport from '../components/Transport';
import { useFollowCode } from '../hooks/useFollowCode';
import { useParty } from '../hooks/useParty';
import { useQueueActions } from '../hooks/useQueueActions';
import { useToast } from '../hooks/useToast';
import { errorMessage } from '../lib/messages';
import { emitAck } from '../lib/socket';
import { storage } from '../lib/storage';

/** A guest has a token once the server has accepted them at least once. */
interface Identity { name: string; token?: string }

type Joined = { guestId: string; guestToken: string; name: string; state: PartyState };

const UNKNOWN_PARTY = errorMessage('PARTY_NOT_FOUND');

export default function Guest() {
  const code = useParams().code!.toUpperCase();
  const [identity, setIdentity] = useState<Identity | null>(() => storage.getGuest(code));
  if (code.length !== 6) return <Message text={UNKNOWN_PARTY} />;
  if (!identity) return <JoinForm code={code} onSubmit={(name) => setIdentity({ name })} />;
  return <Jam urlCode={code} identity={identity} />;
}

function JoinForm({ code, onSubmit }: { code: string; onSubmit: (name: string) => void }) {
  const [name, setName] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) onSubmit(name.trim());
  };
  return (
    <main className="screen center">
      <h1>Join party {code}</h1>
      <form className="stack" onSubmit={submit}>
        <label htmlFor="name">Your name</label>
        <input id="name" value={name} maxLength={30} autoComplete="nickname" onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="primary" disabled={!name.trim()}>Join the jam</button>
      </form>
    </main>
  );
}

function Message({ text }: { text: string }) {
  return (
    <main className="screen center">
      <p>{text}</p>
      <Link to="/">Back to home</Link>
    </main>
  );
}

function Jam({ urlCode, identity }: { urlCode: string; identity: Identity }) {
  const codeRef = useRef(urlCode);
  const identityRef = useRef(identity);
  const [guestId, setGuestId] = useState('');
  const [joinError, setJoinError] = useState<ErrorCode | null>(null);

  const { state, ended, connected } = useParty(async () => {
    const { name, token } = identityRef.current;
    const res = await emitAck<Joined>(EV.join, { code: codeRef.current, name, guestToken: token });
    setJoinError(res.ok ? null : res.error);
    if (res.ok) {
      identityRef.current = { name: res.name, token: res.guestToken };
      storage.setGuest(res.state.code, { name: res.name, token: res.guestToken });
      setGuestId(res.guestId);
    }
    return res;
  });
  if (state) codeRef.current = state.code;
  useFollowCode('j', urlCode, state?.code, (code) => {
    const { name, token } = identityRef.current;
    if (token) storage.setGuest(code, { name, token });
  });

  const [toast, showToast] = useToast();
  const actions = useQueueActions(showToast);
  const [big, setBig] = useState(false);

  if (ended) return <Message text="The party has ended. Thanks for jamming!" />;
  if (joinError === 'PARTY_NOT_FOUND') {
    return <Message text={UNKNOWN_PARTY} />;
  }
  const failed = state?.history.filter((i) => i.failed).slice(0, 3) ?? [];
  const slowDown = joinError === 'RATE_LIMITED' && <p role="alert" className="error">Too many tries — wait a minute.</p>;
  if (!state || !guestId) {
    return (
      <main className="screen center">
        {joinError === 'PARTY_FULL' ? <p role="alert" className="error">{errorMessage(joinError)}</p> : slowDown || <p className="muted">Connecting…</p>}
        <Link to="/">Back to home</Link>
      </main>
    );
  }

  const invite = async () => {
    const url = `${location.origin}/j/${state.code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Join the jam', url });
      else {
        await navigator.clipboard.writeText(url);
        showToast('Link copied');
      }
    } catch {
      showToast(url); // sharing refused or unavailable: show the link to copy by hand
    }
  };

  return (
    <main className="guest">
      {!connected && <p role="status" className="banner">Reconnecting…</p>}
      {slowDown}
      <header className={big ? 'big-player' : 'mini-player'}>
        {big && <button className="ghost close-player" aria-label="Close the player" onClick={() => setBig(false)}><Icon name="down" /></button>}
        <div className="now">
          <NowPlaying item={state.nowPlaying} playback={state.playback} serverNow={state.serverNow} />
          {!big && <button className="open-player" aria-label="Open the player" onClick={() => setBig(true)} />}
        </div>
        <div className="controls">
          <Transport nowPlaying={state.nowPlaying} history={state.history} run={(event, payload) => void actions.run(event, payload)} />
        </div>
      </header>
      <Jukebox
        state={state}
        myId={guestId}
        canRemoveAll={false}
        authHeaders={{ 'x-party-code': state.code, 'x-token': identityRef.current.token! }}
        actions={actions}
        notice={toast}
        queueOnly={big}
        onSearch={() => setBig(false)}
        invite={<button className="pill" onClick={() => void invite()}>Invite</button>}
        footer={
          <>
            {failed.map((i) => (
              <p key={i.id} className="muted small pad">
                {i.addedById === guestId ? `Couldn't play your song: ${i.title}` : `Couldn't play: ${i.title} (added by ${i.addedByName})`}
              </p>
            ))}
            <p className="muted small pad">You're {identityRef.current.name}</p>
          </>
        }
      />
    </main>
  );
}
