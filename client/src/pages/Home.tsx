import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { storage } from '../lib/storage';

export default function Home() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function startParty() {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/parties', { method: 'POST' });
      if (!res.ok) throw new Error(String(res.status));
      const { code, hostToken } = (await res.json()) as { code: string; hostToken: string };
      storage.setHost(code, hostToken);
      navigate(`/host/${code}`);
    } catch {
      setError("Couldn't start a party. Check your connection and try again.");
      setBusy(false);
    }
  }

  function join(e: FormEvent) {
    e.preventDefault();
    if (code.length === 6) navigate(`/j/${code}`);
  }

  return (
    <main className="screen center">
      <h1>YT Jam</h1>
      <p className="muted">One shared queue for the whole party.</p>
      <button className="primary big" onClick={startParty} disabled={busy}>Start a party</button>
      <form className="row" onSubmit={join}>
        <input
          aria-label="Party code"
          placeholder="Party code"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 6))}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" disabled={code.length !== 6}>Join</button>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
    </main>
  );
}
