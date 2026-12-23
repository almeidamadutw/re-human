import type { NextConfig } from "next";
import { hubUrl } from "./src/lib/auth/hub-config";

const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    const hubFrame = { key: "Content-Security-Policy", value: `frame-ancestors ${hubUrl("/").origin}` };
    return [
      { source: "/demo/:path*", headers: [hubFrame] },
      { source: "/painel/:path*", headers: [hubFrame] },
      { source: "/acesso-hub", headers: [hubFrame] },
      { source: "/entrar", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'none'" }] },
    ];
  },
};

export default config;
