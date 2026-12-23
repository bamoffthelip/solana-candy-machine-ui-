import { useCallback, useEffect, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import {
  useCrossmintAuth,
  useWallet as useCrossmintWallet,
} from "@crossmint/client-sdk-react-ui";
import type { WalletNftItem } from "../../../../backend/public-app/api/wallet-nfts";

type TransferResult = {
  transactionId: string;
  hash: string;
  explorerLink: string;
  assetId: string;
  recipient: string;
};

type BalanceSummary = {
  usdc: string;
  sol: string;
};

function isValidSolanaAddress(value: string): boolean {
  try {
    new PublicKey(value.trim());
    return true;
  } catch {
    return false;
  }
}

export function CrossmintNftTransfer() {
  const auth = useCrossmintAuth();
  const { wallet, status: walletStatus } = useCrossmintWallet();

  const [balances, setBalances] = useState<BalanceSummary | null>(null);
  const [balanceError, setBalanceError] = useState("");
  const [nfts, setNfts] = useState<WalletNftItem[]>([]);
  const [nftsLoading, setNftsLoading] = useState(false);
  const [nftsError, setNftsError] = useState("");

  const [assetId, setAssetId] = useState("");
  const [recipient, setRecipient] = useState("");
  const [isTransferring, setIsTransferring] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [transferError, setTransferError] = useState("");
  const [transferResult, setTransferResult] = useState<TransferResult | null>(null);

  const walletAddress = wallet?.address ?? "";

  const loadWalletData = useCallback(async () => {
    if (!wallet || !walletAddress) return;

    setBalanceError("");
    setNftsError("");
    setNftsLoading(true);

    try {
      const bal = await wallet.balances();
      setBalances({
        usdc: bal.usdc?.amount ?? "0",
        sol: bal.nativeToken?.amount ?? "0",
      });
    } catch (err: unknown) {
      setBalanceError(err instanceof Error ? err.message : "Could not load balances");
    }

    try {
      const res = await fetch(`/api/wallet/nfts?owner=${encodeURIComponent(walletAddress)}`);
      const data = (await res.json()) as { assets?: WalletNftItem[]; error?: string };
      if (!res.ok) {
        setNftsError(data.error || `Failed to load NFTs (HTTP ${res.status})`);
      } else {
        const list = Array.isArray(data.assets) ? data.assets : [];
        setNfts(list);
        if (list.length === 1 && !assetId) {
          setAssetId(list[0].id);
        }
      }
    } catch (err: unknown) {
      setNftsError(err instanceof Error ? err.message : "Could not load NFTs");
    } finally {
      setNftsLoading(false);
    }
  }, [wallet, walletAddress, assetId]);

  useEffect(() => {
    if (wallet && walletAddress) {
      void loadWalletData();
    } else {
      setBalances(null);
      setNfts([]);
    }
  }, [wallet, walletAddress, loadWalletData]);

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wallet || !walletAddress) return;

    const cleanAsset = assetId.trim();
    const cleanRecipient = recipient.trim();

    setTransferError("");
    setTransferResult(null);
    setStatusNote("");

    if (!isValidSolanaAddress(cleanAsset)) {
      setTransferError("Please select an NFT or enter a valid Solana asset/mint address.");
      return;
    }
    if (!isValidSolanaAddress(cleanRecipient)) {
      setTransferError("Please enter a valid destination Solana wallet address.");
      return;
    }
    if (cleanRecipient === walletAddress) {
      setTransferError("Destination address cannot be the same as your Crossmint wallet.");
      return;
    }

    setIsTransferring(true);
    try {
      setStatusNote("Initializing wallet signer…");
      await wallet.waitForInit();

      // Crossmint's Wallet.send() always includes `amount`, which causes 400 on NFTs.
      // Call the underlying transfer endpoint directly WITHOUT `amount`, then approve via SDK.
      setStatusNote("Creating transfer transaction…");
      const tokenLocator = `solana:${cleanAsset}`;
      const body: Record<string, string> = { recipient: cleanRecipient };
      if (wallet.signer) {
        body.signer = wallet.signer.locator();
      }

      const created = (await wallet.apiClient.send(
        "me:solana:smart",
        tokenLocator,
        body as unknown as Parameters<typeof wallet.apiClient.send>[2]
      )) as unknown as {
        id?: string;
        error?: boolean | { message?: string };
        message?: string;
      };

      const createdErrorMessage =
        created?.message ||
        (typeof created?.error === "object" && created.error?.message) ||
        "";

      if (!created?.id || created.error || createdErrorMessage) {
        throw new Error(
          createdErrorMessage || "Crossmint rejected the transfer request."
        );
      }

      setStatusNote(
        "Awaiting your approval… Check the Crossmint verification prompt (and your email if asked for a code)."
      );
      const approved = await wallet.approve({ transactionId: created.id });

      const txHash =
        approved && "hash" in approved && typeof approved.hash === "string"
          ? approved.hash
          : "";
      const explorerLink =
        approved && "explorerLink" in approved && typeof approved.explorerLink === "string" && approved.explorerLink
          ? approved.explorerLink
          : txHash
            ? `https://solscan.io/tx/${txHash}`
            : "";

      setTransferResult({
        transactionId: created.id,
        hash: txHash,
        explorerLink,
        assetId: cleanAsset,
        recipient: cleanRecipient,
      });
      setStatusNote("");
      void loadWalletData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const expiredHint =
        msg.toLowerCase().includes("blockheight") ||
        msg.toLowerCase().includes("expired") ||
        msg.toLowerCase().includes("timeout")
          ? " If the Solana transaction timed out while entering your email code, click Transfer NFT again — your signing session is now active."
          : "";
      setTransferError(`${msg}${expiredHint}`);
      setStatusNote("");
    } finally {
      setIsTransferring(false);
    }
  };

  const authBusy = auth.status === "initializing" || auth.status === "in-progress";

  return (
    <div className="space-y-6">
      {/* Sign-in / Wallet card */}
      <section className="rounded-xl border border-white/10 bg-black/30 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">1. Your Crossmint Wallet</h2>
            <p className="text-xs opacity-70">
              Sign in with the email or Google account you used to claim your NFT.
            </p>
          </div>
          {auth.status === "logged-in" ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-xs border border-white/15"
                onClick={() => void loadWalletData()}
                disabled={nftsLoading || !walletAddress}
              >
                {nftsLoading ? "Refreshing…" : "Refresh"}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-xs border border-white/15"
                onClick={() => void auth.logout()}
              >
                Sign out
              </button>
            </div>
          ) : null}
        </div>

        {auth.status !== "logged-in" ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={authBusy}
            onClick={() => auth.login()}
          >
            {authBusy ? "Loading Crossmint…" : "Sign in with Crossmint"}
          </button>
        ) : walletStatus === "in-progress" || !walletAddress ? (
          <p className="text-sm opacity-75">Loading your Solana wallet…</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs">
              <p className="opacity-70">Wallet address</p>
              <p className="mt-1 break-all font-mono text-emerald-200">{walletAddress}</p>
              {auth.user?.email ? (
                <p className="mt-1 text-[11px] opacity-65">Signed in as {auth.user.email}</p>
              ) : null}
            </div>
            <div className="rounded-lg border border-white/10 bg-black/25 p-3 text-xs">
              <p className="opacity-70">Fee balance (Crossmint relayer bills ~0.001 USDC)</p>
              {balances ? (
                <div className="mt-1 space-y-0.5 font-mono">
                  <p>USDC: {balances.usdc}</p>
                  <p className="opacity-70">SOL: {balances.sol}</p>
                </div>
              ) : balanceError ? (
                <p className="mt-1 text-red-300">{balanceError}</p>
              ) : (
                <p className="mt-1 opacity-60">Loading balances…</p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* NFT picker + Transfer form */}
      {walletAddress ? (
        <section className="rounded-xl border border-white/10 bg-black/30 p-5 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-white">2. Select NFT & Destination</h2>
            <p className="text-xs opacity-70">
              Click an NFT below or paste its Solana asset/mint address, then enter the recipient
              wallet (for example, your Phantom or Solflare address).
            </p>
          </div>

          {nftsError ? (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              Could not auto-load NFTs: {nftsError}. You can still paste the asset address manually
              below.
            </div>
          ) : null}

          {nftsLoading ? (
            <p className="text-xs opacity-70">Loading NFTs in your wallet…</p>
          ) : nfts.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {nfts.map((nft) => {
                const selected = assetId.trim() === nft.id;
                return (
                  <button
                    key={nft.id}
                    type="button"
                    onClick={() => setAssetId(nft.id)}
                    className={`flex items-center gap-3 rounded-lg border p-2.5 text-left transition ${
                      selected
                        ? "border-indigo-400 bg-indigo-500/15"
                        : "border-white/10 bg-black/25 hover:border-white/25"
                    }`}
                  >
                    {nft.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={nft.image}
                        alt={nft.name}
                        className="h-14 w-14 flex-shrink-0 rounded-md object-cover bg-black/40"
                      />
                    ) : (
                      <div className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-md bg-white/5 text-[10px] opacity-60">
                        NFT
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-white">{nft.name}</p>
                      <p className="truncate font-mono text-[10px] opacity-65">{nft.id}</p>
                      {nft.compressed ? (
                        <span className="mt-1 inline-block rounded bg-white/10 px-1.5 py-0.5 text-[10px] opacity-80">
                          Compressed NFT
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs opacity-65">No NFTs found in this wallet.</p>
          )}

          <form onSubmit={(e) => void handleTransfer(e)} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-white/85 mb-1">
                NFT Asset / Mint Address
              </label>
              <input
                type="text"
                value={assetId}
                onChange={(e) => setAssetId(e.target.value)}
                placeholder="e.g. BnWQrjxmhxAsFE1QeHd85mUdVQfEShwAU9aw2v3qLyTg"
                className="input input-bordered input-sm w-full bg-black/40 font-mono text-xs"
                disabled={isTransferring}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-white/85 mb-1">
                Destination Solana Wallet Address
              </label>
              <input
                type="text"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="Paste Phantom, Solflare, or other Solana address"
                className="input input-bordered input-sm w-full bg-black/40 font-mono text-xs"
                disabled={isTransferring}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={isTransferring || !assetId.trim() || !recipient.trim()}
            >
              {isTransferring ? "Transferring…" : "Transfer NFT"}
            </button>
          </form>

          {statusNote ? (
            <div className="rounded-lg border border-indigo-400/30 bg-indigo-500/10 p-3 text-xs text-indigo-100">
              {statusNote}
            </div>
          ) : null}

          {transferError ? (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200 break-words">
              {transferError}
            </div>
          ) : null}

          {transferResult ? (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-100 space-y-2">
              <p className="font-semibold text-emerald-200">Transfer confirmed on Solana</p>
              <p className="break-all">
                <span className="opacity-70">Asset: </span>
                <span className="font-mono">{transferResult.assetId}</span>
              </p>
              <p className="break-all">
                <span className="opacity-70">Recipient: </span>
                <span className="font-mono">{transferResult.recipient}</span>
              </p>
              {transferResult.hash ? (
                <p className="break-all">
                  <span className="opacity-70">Signature: </span>
                  <span className="font-mono">{transferResult.hash}</span>
                </p>
              ) : null}
              {transferResult.explorerLink ? (
                <p>
                  <a
                    href={transferResult.explorerLink}
                    target="_blank"
                    rel="noreferrer"
                    className="underline text-emerald-200 hover:text-white"
                  >
                    View transaction on Solscan
                  </a>
                </p>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
