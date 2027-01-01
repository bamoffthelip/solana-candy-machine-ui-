type SignableWallet = {
  waitForInit: () => Promise<void>;
  needsRecovery: () => boolean;
  recover: () => Promise<void>;
  useSigner: (signer: { type: "email"; email: string }) => Promise<void>;
  signer?: { locator: () => string };
};

/**
 * Attach a usable signer before send/transfer.
 * Crossmint leaves the wallet read-only when several device signers exist and
 * this browser has not selected one yet. Prefer the local device key; fall back
 * to the email recovery signer.
 */
export async function ensureWalletSigner(
  wallet: SignableWallet,
  email?: string
): Promise<void> {
  await wallet.waitForInit();

  // Stop if recovery fails or the user cancels, so the transfer is not submitted.
  if (wallet.needsRecovery()) {
    await wallet.recover();
  }

  if (!wallet.signer && email) {
    await wallet.useSigner({ type: "email", email });
  }

  if (!wallet.signer) {
    throw new Error("WALLET_SIGNER_MISSING");
  }
}

function extractErrorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const jsonStart = raw.indexOf("{");
  if (jsonStart < 0) return raw;
  try {
    const parsed = JSON.parse(raw.slice(jsonStart)) as {
      message?: string;
      revert?: { reason?: string };
      error?: { message?: string; revert?: { reason?: string } };
    };
    return (
      parsed.revert?.reason ||
      parsed.error?.revert?.reason ||
      parsed.message ||
      parsed.error?.message ||
      raw
    );
  } catch {
    return raw;
  }
}

export function friendlyWalletError(
  err: unknown,
  action: "send" | "transfer"
): string {
  const raw = err instanceof Error ? err.message : String(err);
  const message = extractErrorText(err);
  const lower = `${raw} ${message}`.toLowerCase();
  const retryLabel = action === "send" ? "Send" : "Transfer NFT";

  if (
    lower.includes("transaction_expired") ||
    lower.includes("expired") ||
    lower.includes("blockheight") ||
    lower.includes("timeout")
  ) {
    return `The approval window expired before the transaction was submitted. Click ${retryLabel} again and approve promptly.`;
  }

  if (
    lower.includes("wallet_signer_missing") ||
    lower.includes("read-only") ||
    lower.includes("no signer")
  ) {
    return "This browser does not have a signing key for the wallet yet. Reload the page, or sign out and sign back in, then try again.";
  }

  if (message.length > 280 || message.trim().startsWith("{")) {
    return "The wallet could not complete that request. Reload the page and try again.";
  }

  return message;
}
