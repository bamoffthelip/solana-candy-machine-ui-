import { useCallback, useEffect, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import {
  useCrossmintAuth,
  useWallet as useCrossmintWallet,
} from "@crossmint/client-sdk-react-ui";
import type { WalletNftItem } from "../../../../backend/public-app/api/wallet-nfts";
import { WalletReceiveQr } from "./WalletReceiveQr";
import {
  WalletActivity,
  parseCrossmintTransactions,
  type WalletActivityItem,
} from "./WalletActivity";

type TransferResult = {
  transactionId: string;
  hash: string;
  explorerLink: string;
  assetId: string;
  recipient: string;
};

type TokenSendResult = {
  transactionId: string;
  hash: string;
  explorerLink: string;
  token: "usdc" | "sol";
  amount: string;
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

/**
 * "My Wallet": the signed-in user's Crossmint Solana wallet on unifycrypto.net.
 * Shows the address (copy / Solscan), SOL and USDC balances, collectibles, and an
 * NFT transfer form. Uses the same client session as the claim flow.
 */
export function CrossmintWallet() {
  const auth = useCrossmintAuth();
  const { wallet, status: walletStatus } = useCrossmintWallet();

  const [balances, setBalances] = useState<BalanceSummary | null>(null);
  const [balanceError, setBalanceError] = useState("");
  const [nfts, setNfts] = useState<WalletNftItem[]>([]);
  const [nftsLoading, setNftsLoading] = useState(false);
  const [nftsError, setNftsError] = useState("");
  const [activity, setActivity] = useState<WalletActivityItem[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState("");
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);

  // Send SOL / USDC form state
  const [showSendTokens, setShowSendTokens] = useState(false);
  const [sendToken, setSendToken] = useState<"usdc" | "sol">("usdc");
  const [sendAmount, setSendAmount] = useState("");
  const [sendRecipient, setSendRecipient] = useState("");
  const [isSendingToken, setIsSendingToken] = useState(false);
  const [sendStatusNote, setSendStatusNote] = useState("");
  const [sendError, setSendError] = useState("");
  const [sendResult, setSendResult] = useState<TokenSendResult | null>(null);

  // NFT transfer form state
  const [assetId, setAssetId] = useState("");
  const [recipient, setRecipient] = useState("");
  const [isTransferring, setIsTransferring] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [transferError, setTransferError] = useState("");
  const [transferResult, setTransferResult] = useState<TransferResult | null>(null);

  const walletAddress = wallet?.address ?? "";
  const selectedNft = nfts.find((n) => n.id === assetId.trim()) ?? null;

  const loadWalletData = useCallback(async () => {
    if (!wallet || !walletAddress) return;

    setBalanceError("");
    setNftsError("");
    setActivityError("");
    setNftsLoading(true);
    setActivityLoading(true);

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
        // Pre-select the NFT only if the user has exactly one and hasn't picked anything yet.
        setAssetId((prev) => (!prev && list.length === 1 ? list[0].id : prev));
      }
    } catch (err: unknown) {
      setNftsError(err instanceof Error ? err.message : "Could not load NFTs");
    } finally {
      setNftsLoading(false);
    }

    try {
      const txs = await wallet.transactions();
      setActivity(parseCrossmintTransactions(txs));
    } catch (err: unknown) {
      setActivityError(err instanceof Error ? err.message : "Could not load activity");
    } finally {
      setActivityLoading(false);
    }
  }, [wallet, walletAddress]);

  useEffect(() => {
    if (wallet && walletAddress) {
      void loadWalletData();
    } else {
      setBalances(null);
      setNfts([]);
      setActivity([]);
    }
  }, [wallet, walletAddress, loadWalletData]);

  const copyAddress = async () => {
    if (!walletAddress) return;
    try {
      await navigator.clipboard.writeText(walletAddress);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked by the browser; the address is still selectable on screen.
    }
  };

  const handleSendToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wallet || !walletAddress) return;

    const cleanRecipient = sendRecipient.trim();
    const cleanAmount = sendAmount.trim();
    const numericAmount = Number(cleanAmount);

    setSendError("");
    setSendResult(null);
    setSendStatusNote("");

    if (!isValidSolanaAddress(cleanRecipient)) {
      setSendError("Please enter a valid destination Solana wallet address.");
      return;
    }
    if (cleanRecipient === walletAddress) {
      setSendError("Destination address cannot be the same as your wallet.");
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setSendError("Please enter an amount greater than 0.");
      return;
    }
    const available = balances ? Number(balances[sendToken]) : NaN;
    if (Number.isFinite(available) && numericAmount > available) {
      setSendError(
        `Insufficient ${sendToken.toUpperCase()} balance (available: ${balances?.[sendToken]}).`
      );
      return;
    }

    setIsSendingToken(true);
    try {
      setSendStatusNote("Initializing wallet signer…");
      await wallet.waitForInit();

      setSendStatusNote(
        "Creating and approving transfer… Check the Crossmint verification prompt (and your email if asked for a code)."
      );
      const result = await wallet.send(cleanRecipient, sendToken, cleanAmount);
      const txHash = result?.hash ?? "";
      const explorerLink =
        result?.explorerLink || (txHash ? `https://solscan.io/tx/${txHash}` : "");

      setSendResult({
        transactionId: result?.transactionId ?? "",
        hash: txHash,
        explorerLink,
        token: sendToken,
        amount: cleanAmount,
        recipient: cleanRecipient,
      });
      setSendStatusNote("");
      setSendAmount("");
      void loadWalletData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const lower = msg.toLowerCase();
      const expiredHint =
        lower.includes("blockheight") || lower.includes("expired") || lower.includes("timeout")
          ? " If the Solana transaction timed out while entering your email code, click Send again — your signing session is now active."
          : "";
      setSendError(`${msg}${expiredHint}`);
      setSendStatusNote("");
    } finally {
      setIsSendingToken(false);
    }
  };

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
      setTransferError("Destination address cannot be the same as your wallet.");
      return;
    }

    setIsTransferring(true);
    try {
      setStatusNote("Initializing wallet signer…");
      await wallet.waitForInit();

      // Crossmint's Wallet.send() always includes `amount`, which makes NFT transfers fail.
      // Call the transfer endpoint directly WITHOUT `amount`, then approve via the SDK.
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
        throw new Error(createdErrorMessage || "Crossmint rejected the transfer request.");
      }

      setStatusNote(
        "Awaiting your approval… Check the Crossmint verification prompt (and your email if asked for a code)."
      );
      const approved = await wallet.approve({ transactionId: created.id });

      const txHash =
        approved && "hash" in approved && typeof approved.hash === "string" ? approved.hash : "";
      const explorerLink =
        approved &&
        "explorerLink" in approved &&
        typeof approved.explorerLink === "string" &&
        approved.explorerLink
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
      setAssetId("");
      void loadWalletData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const lower = msg.toLowerCase();
      const expiredHint =
        lower.includes("blockheight") || lower.includes("expired") || lower.includes("timeout")
          ? " If the Solana transaction timed out while entering your email code, click Transfer NFT again — your signing session is now active."
          : "";
      setTransferError(`${msg}${expiredHint}`);
      setStatusNote("");
    } finally {
      setIsTransferring(false);
    }
  };

  const authBusy = auth.status === "initializing" || auth.status === "in-progress";

  if (auth.status !== "logged-in") {
    return (
      <section className="rounded-xl border border-white/10 bg-black/30 p-5 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Sign in to see your wallet</h2>
          <p className="text-xs opacity-70">
            Use the same email or Google account you used to claim your NFT. Your wallet is
            created automatically the first time you sign in.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={authBusy}
          onClick={() => auth.login()}
        >
          {authBusy ? "Loading Crossmint…" : "Sign in with Crossmint"}
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Account + address */}
      <section className="rounded-xl border border-white/10 bg-black/30 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">Your Solana wallet</h2>
            {auth.user?.email ? (
              <p className="text-xs opacity-70">Signed in as {auth.user.email}</p>
            ) : null}
          </div>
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
        </div>

        {walletStatus === "in-progress" || !walletAddress ? (
          <p className="text-sm opacity-75">Loading your Solana wallet…</p>
        ) : (
          <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs space-y-2">
            <p className="opacity-70">Wallet address (send SOL or USDC on Solana here to fund it)</p>
            <p className="break-all font-mono text-emerald-200">{walletAddress}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-xs border border-white/15"
                onClick={() => void copyAddress()}
              >
                {copied ? "Copied!" : "Copy address"}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-xs border border-white/15"
                onClick={() => setShowQr((v) => !v)}
              >
                {showQr ? "Hide QR code" : "Receive QR"}
              </button>
              <a
                href={`https://solscan.io/account/${walletAddress}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost btn-xs border border-white/15"
              >
                View on Solscan
              </a>
            </div>
            {showQr ? <WalletReceiveQr address={walletAddress} /> : null}
          </div>
        )}
      </section>

      {/* Balances + Send SOL/USDC */}
      {walletAddress ? (
        <section className="rounded-xl border border-white/10 bg-black/30 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-white">Balances</h2>
            <button
              type="button"
              className="btn btn-ghost btn-xs border border-white/15"
              onClick={() => setShowSendTokens((v) => !v)}
            >
              {showSendTokens ? "Close Send" : "Send SOL / USDC"}
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-white/10 bg-black/25 p-3 text-xs">
              <p className="opacity-70">SOL</p>
              <p className="mt-1 font-mono text-base text-white">
                {balances ? balances.sol : balanceError ? "—" : "Loading…"}
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/25 p-3 text-xs">
              <p className="opacity-70">USDC</p>
              <p className="mt-1 font-mono text-base text-white">
                {balances ? balances.usdc : balanceError ? "—" : "Loading…"}
              </p>
            </div>
          </div>
          {balanceError ? (
            <p className="text-xs text-red-300">Could not load balances: {balanceError}</p>
          ) : (
            <p className="text-[11px] opacity-60">
              Transfers out of this wallet use about 0.001 USDC for the network fee. Keep a little
              USDC here so transfers can go through.
            </p>
          )}

          {showSendTokens ? (
            <form
              onSubmit={(e) => void handleSendToken(e)}
              className="space-y-3 rounded-lg border border-white/10 bg-black/25 p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-white/85">Token:</span>
                {(["usdc", "sol"] as const).map((tok) => (
                  <button
                    key={tok}
                    type="button"
                    disabled={isSendingToken}
                    onClick={() => setSendToken(tok)}
                    className={`btn btn-xs ${
                      sendToken === tok
                        ? "btn-primary"
                        : "btn-ghost border border-white/15"
                    }`}
                  >
                    {tok.toUpperCase()}
                  </button>
                ))}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-white/85">
                    Amount ({sendToken.toUpperCase()})
                  </label>
                  {balances ? (
                    <button
                      type="button"
                      disabled={isSendingToken}
                      onClick={() => setSendAmount(balances[sendToken])}
                      className="text-[11px] underline opacity-70 hover:opacity-100"
                    >
                      Max: {balances[sendToken]}
                    </button>
                  ) : null}
                </div>
                <input
                  type="text"
                  inputMode="decimal"
                  value={sendAmount}
                  onChange={(e) => setSendAmount(e.target.value)}
                  placeholder={sendToken === "usdc" ? "e.g. 1.00" : "e.g. 0.05"}
                  className="input input-bordered input-sm w-full bg-black/40 font-mono text-xs"
                  disabled={isSendingToken}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-white/85 mb-1">
                  Destination Solana Wallet Address
                </label>
                <input
                  type="text"
                  value={sendRecipient}
                  onChange={(e) => setSendRecipient(e.target.value)}
                  placeholder="Paste Phantom, Solflare, or other Solana address"
                  className="input input-bordered input-sm w-full bg-black/40 font-mono text-xs"
                  disabled={isSendingToken}
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={isSendingToken || !sendAmount.trim() || !sendRecipient.trim()}
              >
                {isSendingToken
                  ? `Sending ${sendToken.toUpperCase()}…`
                  : `Send ${sendToken.toUpperCase()}`}
              </button>

              {sendStatusNote ? (
                <div className="rounded-lg border border-indigo-400/30 bg-indigo-500/10 p-3 text-xs text-indigo-100">
                  {sendStatusNote}
                </div>
              ) : null}

              {sendError ? (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200 break-words">
                  {sendError}
                </div>
              ) : null}

              {sendResult ? (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-100 space-y-1">
                  <p className="font-semibold text-emerald-200">
                    Sent {sendResult.amount} {sendResult.token.toUpperCase()} on Solana
                  </p>
                  <p className="break-all">
                    <span className="opacity-70">Recipient: </span>
                    <span className="font-mono">{sendResult.recipient}</span>
                  </p>
                  {sendResult.explorerLink ? (
                    <p>
                      <a
                        href={sendResult.explorerLink}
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
            </form>
          ) : null}
        </section>
      ) : null}

      {/* Collectibles + transfer */}
      {walletAddress ? (
        <section id="transfer" className="rounded-xl border border-white/10 bg-black/30 p-5 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-white">Your collectibles</h2>
            <p className="text-xs opacity-70">
              Click an NFT to select it, or paste its Solana asset/mint address. Then enter the
              destination wallet (for example, your Phantom or Solflare address) and transfer it.
            </p>
          </div>

          {nftsError ? (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              Could not load NFTs: {nftsError}. You can still paste the asset address manually below.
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
                      <div className="mt-1 flex flex-wrap gap-1">
                        {nft.animationUrl ? (
                          <span className="inline-block rounded bg-indigo-500/25 px-1.5 py-0.5 text-[10px] text-indigo-200">
                            Video
                          </span>
                        ) : null}
                        {nft.compressed ? (
                          <span className="inline-block rounded bg-white/10 px-1.5 py-0.5 text-[10px] opacity-80">
                            Compressed NFT
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs opacity-65">No collectibles found in this wallet yet.</p>
          )}

          {selectedNft ? (
            <div className="rounded-lg border border-white/15 bg-black/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white">{selectedNft.name}</h3>
                <a
                  href={`https://solscan.io/token/${selectedNft.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] underline opacity-75 hover:opacity-100"
                >
                  View on Solscan
                </a>
              </div>
              {selectedNft.animationUrl ? (
                <video
                  key={selectedNft.id}
                  src={selectedNft.animationUrl}
                  poster={selectedNft.image || undefined}
                  controls
                  playsInline
                  preload="metadata"
                  className="w-full max-h-80 rounded-lg bg-black object-contain"
                />
              ) : selectedNft.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={selectedNft.image}
                  alt={selectedNft.name}
                  className="w-full max-h-80 rounded-lg bg-black/50 object-contain"
                />
              ) : null}
              {selectedNft.description ? (
                <p className="text-xs leading-relaxed opacity-75">{selectedNft.description}</p>
              ) : null}
            </div>
          ) : null}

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

      {/* Recent activity */}
      {walletAddress ? (
        <WalletActivity
          items={activity}
          loading={activityLoading}
          error={activityError}
        />
      ) : null}
    </div>
  );
}
