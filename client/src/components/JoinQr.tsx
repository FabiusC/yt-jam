import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export default function JoinQr({ code }: { code: string }) {
  const [src, setSrc] = useState('');

  useEffect(() => {
    let alive = true;
    // SVG stays sharp at TV size.
    QRCode.toString(`${location.origin}/j/${code}`, { type: 'svg', margin: 2 }).then((svg) => {
      if (alive) setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    });
    return () => { alive = false; };
  }, [code]);

  return (
    <section className="join-qr">
      {src && <img src={src} alt={`QR code to join party ${code}`} />}
      <div>
        <p className="muted">Join at</p>
        <p className="join-url">{location.host}/j/{code}</p>
        <p className="party-code" data-testid="party-code">{code}</p>
      </div>
    </section>
  );
}
