/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['three', '@react-three/fiber', '@react-three/drei'],
  // The demo pack's Maximo extract and telemetry replay are read from disk by the
  // /api/eaiq routes; make sure a deployment carries them.
  outputFileTracingIncludes: {
    '/api/eaiq/**': ['./data/eaiq-pack/**/*', './public/eaiq/cobie_spec.json'],
  },
  // Suppress Leaflet SSR issues — it uses window
  webpack: (config) => {
    config.resolve.fallback = { fs: false };
    return config;
  },
};

export default nextConfig;
