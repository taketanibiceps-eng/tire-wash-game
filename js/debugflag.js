// 確認用の入口（アドレスの ?debug）。ゲームの中身を外から操作できるので、
// 手元のパソコンで開いたとき（自動の確認）だけ使えるようにし、公開ページでは開かない。

const LOCAL = ['localhost', '127.0.0.1', '[::1]'];

export function debugAllowed(search, hostname) {
  return new URLSearchParams(search).has('debug') && LOCAL.includes(hostname);
}
