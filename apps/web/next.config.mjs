const config = {
  async rewrites() {
    return [{ source: '/backend/:path*', destination: 'http://127.0.0.1:3333/api/:path*' }];
  },
};
export default config;
