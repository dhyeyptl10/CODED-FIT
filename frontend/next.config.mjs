// The app's laptop preview (Expo web, port 8081) shows this site in a frame. The phone app uses a
// WebView, so the live shop (SITE_URL set at build) is never framed by anything else.
const live = !!process.env.SITE_URL?.startsWith('https://');

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  images: {
    unoptimized: true
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(self)' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        ...(live ? [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000' }
        ] : []),
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Content-Security-Policy', value: "object-src 'none'; base-uri 'self'; frame-ancestors 'self'" + (live ? '' : ' http://localhost:8081') }
      ]
    }];
  },
  async redirects() {
    return Object.entries({'index':'/','shop':'/shop','product':'/shop','auth':'/account','cart':'/cart','order-success':'/account/orders','body-visualizer':'/visualizer','fit-profile':'/visualizer','onboarding':'/visualizer','customize':'/bespoke','editor':'/bespoke','tryon':'/try-on','dashboard':'/account','concierge':'/bespoke','admin':'/admin','qr':'/'}).map(([from,to])=>({source:'/'+from+'.html',destination:to,permanent:false}));
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${process.env.API_ORIGIN || 'http://localhost:5000'}/api/:path*`
      },
      {
        source: '/uploads/media/:file',
        destination: `${process.env.API_ORIGIN || 'http://localhost:5000'}/uploads/media/:file`
      },
      {
        source: '/uploads/tryon/:file',
        destination: `${process.env.API_ORIGIN || 'http://localhost:5000'}/uploads/tryon/:file`
      }
    ];
  }
};

export default nextConfig;
