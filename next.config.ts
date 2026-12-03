import type { NextConfig } from "next";

const config: NextConfig = {
  async headers() {
    const value = process.env.CEO_HUB_ORIGIN;
    if (!value) return [];
    const origin = new URL(value).origin;
    return [{source:"/:path*", headers:[
      {key:"Content-Security-Policy",value:"frame-ancestors 'self' " + origin},
      {key:"Referrer-Policy",value:"strict-origin-when-cross-origin"},
    ]}];
  },
  poweredByHeader: false,
};

export default config;
