import { useEffect, useState } from "react";
import QRCode from "qrcode";

type WalletReceiveQrProps = {
  address: string;
};

export function WalletReceiveQr({ address }: WalletReceiveQrProps) {
  const [dataUrl, setDataUrl] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setError("");
    void QRCode.toDataURL(address, {
      width: 192,
      margin: 2,
      color: { dark: "#09090b", light: "#ffffff" },
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not generate QR code");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [address]);

  if (error) {
    return <p className="text-xs text-red-300">{error}</p>;
  }

  if (!dataUrl) {
    return <p className="text-xs opacity-60">Generating QR code…</p>;
  }

  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-white/10 bg-black/30 p-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={dataUrl}
        alt={`Solana wallet QR code for ${address}`}
        className="h-44 w-44 rounded-md bg-white p-1"
      />
      <p className="text-[11px] opacity-70 text-center">
        Scan with Phantom, Solflare, or any Solana wallet to send SOL, USDC, or NFTs here.
      </p>
    </div>
  );
}
