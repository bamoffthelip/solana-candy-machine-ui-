import type { NextPage } from "next";
import Head from "next/head";
import dynamic from "next/dynamic";
import { useCrossmintEmbedded } from "../../shared/contexts/crossmint-embedded-context";

const CrossmintWalletDynamic = dynamic(
  () => import("../components/wallet/CrossmintWallet").then((m) => m.CrossmintWallet),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-xl border border-white/10 bg-black/30 p-5 text-sm opacity-75">
        Loading your wallet…
      </div>
    ),
  }
);

const WalletPage: NextPage = () => {
  const { embeddedWalletReady, crossmintModuleError } = useCrossmintEmbedded();

  return (
    <>
      <Head>
        <title>My Wallet | Unify</title>
        <meta
          name="description"
          content="View your SOL and USDC balances, your collectibles, and transfer NFTs to another Solana wallet."
        />
      </Head>

      <main className="mx-auto w-full max-w-3xl p-4 space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-br from-indigo-500 to-fuchsia-500">
            My Wallet
          </h1>
          <p className="mt-2 text-sm opacity-75">
            Your Unify collectibles and balances. Sign in with the email or Google account you used
            to claim your NFT.
          </p>
        </div>

        {crossmintModuleError ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200">
            Wallet failed to load in this browser: {crossmintModuleError}
          </div>
        ) : !embeddedWalletReady ? (
          <div className="rounded-xl border border-white/10 bg-black/30 p-5 text-sm opacity-75">
            Loading your wallet…
          </div>
        ) : (
          <CrossmintWalletDynamic />
        )}
      </main>
    </>
  );
};

export default WalletPage;
