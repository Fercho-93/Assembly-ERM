// Servidor de señalización de PeerJS. Por defecto el público y gratuito (0.peerjs.com);
// se puede usar uno propio con ?peer=host:puerto (se pasa también a los móviles por el QR).
function peerOptions() {
  const v = new URLSearchParams(location.search).get('peer');
  if (!v) return {};
  const [host, port] = v.split(':');
  const secure = location.protocol === 'https:';
  return { host, port: Number(port) || (secure ? 443 : 80), path: '/', secure };
}
function peerQuery() {
  const v = new URLSearchParams(location.search).get('peer');
  return v ? `&peer=${encodeURIComponent(v)}` : '';
}
