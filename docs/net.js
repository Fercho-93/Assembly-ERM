// Red: la pantalla principal y los móviles se hablan a través de un servidor MQTT
// público (por WebSocket seguro). Funciona con wifi, con datos móviles o mezclando ambos.
//
// Temas de una sala:
//   lasala/v2/<SALA>/h        pantalla -> todos (estado y posiciones)
//   lasala/v2/<SALA>/p/<cid>  pantalla -> un móvil concreto
//   lasala/v2/<SALA>/u        móviles -> pantalla
const Net = (() => {
  const BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt',
  ];
  const params = new URLSearchParams(location.search);
  const custom = params.get('broker'); // para pruebas: ?broker=ws://localhost:8888

  const brokerUrl = (i) => custom || BROKERS[i % BROKERS.length];
  const brokerCount = custom ? 1 : BROKERS.length;
  const topic = (room, ...rest) => ['lasala', 'v2', room, ...rest].join('/');
  const randomId = (n = 10) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => (b % 36).toString(36)).join('');

  // Parámetros que la pantalla pasa a los móviles en el enlace del QR.
  const linkParams = (i) => (custom ? `&broker=${encodeURIComponent(custom)}` : `&b=${i}`);
  const brokerIndex = () => Number(params.get('b')) || 0;

  function connect(url, clientId, extra = {}) {
    return mqtt.connect(url, {
      clientId,
      keepalive: 20,
      reconnectPeriod: 2000,
      connectTimeout: 8000,
      clean: true,
      ...extra,
    });
  }

  const encode = (msg) => JSON.stringify(msg);
  function decode(buf) {
    try {
      return JSON.parse(typeof buf === 'string' ? buf : new TextDecoder().decode(buf));
    } catch {
      return null;
    }
  }

  return { brokerUrl, brokerCount, topic, randomId, linkParams, brokerIndex, connect, encode, decode };
})();
