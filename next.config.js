/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    "@crossmint/client-sdk-react-ui",
    "@crossmint/client-sdk-react-base",
    "@crossmint/wallets-sdk",
  ],
  async redirects() {
    return [
      { source: "/wallet/transfer", destination: "/wallet", permanent: false },
    ];
  },
};

module.exports = nextConfig
