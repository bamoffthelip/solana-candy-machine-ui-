import type { NextPage } from "next";
import Head from "next/head";
import dynamic from "next/dynamic";
import { useCrossmintEmbedded } from "../../shared/contexts/crossmint-embedded-context";

const CrossmintNftTransferDynamic = dynamic(
  () =>
    import("../components/wallet/CrossmintNftTransfer").then(
      (m) => m.CrossmintNftTransfer
    ),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-xl border border-white/10 bg-black/30 p-5 text-sm opacity-75">
        Loading Crossmint wallet tools…
      </div>
    ),
  }
);

const WalletTransferPage: NextPage = () => {
  const { embeddedWalletReady, crossmintModuleError } = useCrossmintEmbedded();

  return (
    <>
      <Head>
        <title>Transfer Crossmint NFT | Unify</title>
        <meta
          name="description"
          content="Sign in to your Crossmint Solana wallet and transfer your NFT to any Solana address."
        />
      </Head>

      <main className="mx-auto w-full max-w-3xl p-4 space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-br from-indigo-500 to-fuchsia-500">
            Transfer Crossmint NFT
          </h1>
          <p className="mt-2 text-sm opacity-75">
            Move a digital collectible from your Crossmint email/Google wallet to an external
            Solana wallet such as Phantom or Solflare.
          </p>
        </div>

        {crossmintModuleError ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200">
            Crossmint failed to load in this browser: {crossmintModuleError}
          </div>
        ) : !embeddedWalletReady ? (
          <div className="rounded-xl border border-white/10 bg-black/30 p-5 text-sm opacity-75">
            Loading Crossmint…
          </div>
        ) : (
          <CrossmintNftTransferDynamic />
        )}
      </main>
    </>
  );
};

export default WalletTransferPage;
