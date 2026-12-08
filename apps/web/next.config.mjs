const config = {
  async rewrites() {
    return [
      { source: '/app/:path*', destination: 'http://127.0.0.1:3333/app/:path*' },
      { source: '/api/:path*', destination: 'http://127.0.0.1:3333/api/:path*' },
      { source: '/backend/:path*', destination: 'http://127.0.0.1:3333/api/:path*' },
    ];
  },
};
export default config;
