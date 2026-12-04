# La Sala

Juego de preguntas para jugar en grupo con el móvil, con un estilo de party game colorido. Cada persona escanea un QR, entra en la sala y aparece como un personaje gominola con su propio disfraz (hay 36 distintos, uno por jugador; antes de empezar se puede cambiar con «Cambiar disfraz»). Cada uno **maneja su avatar con un joystick en el móvil** y ve la sala en directo, con todos los demás moviéndose a la vez. Cuando el administrador empieza, sale una pregunta con cuenta atrás y hay que llevar el avatar al bloque **A, B, C o D** de la respuesta correcta. Al acabar el tiempo se abre el suelo: quien no está en el bloque correcto cae al foso y queda eliminado.

Es una web estática (carpeta `docs/`), así que funciona en **GitHub Pages** sin servidor propio:
la pantalla principal hace de servidor dentro del navegador, y ella y los móviles se pasan los mensajes
a través de un servidor MQTT público y gratuito (por WebSocket seguro). Si uno no responde, se prueba el siguiente
(EMQX, HiveMQ, Mosquitto).

## Publicarlo en GitHub Pages

1. En GitHub: **Settings → Pages**.
2. En *Build and deployment*, *Source*: **Deploy from a branch**.
3. *Branch*: la rama del juego y la carpeta **`/docs`**. Guardar.
4. En uno o dos minutos estará en `https://<usuario>.github.io/<repositorio>/`.

## Jugar

- **Pantalla principal** (`index.html`): ábrela en el ordenador del proyector. Crea una sala con un código de 5 letras y muestra el QR.
  Quien abre esta página es el administrador.
- **Jugadores**: escanean el QR (abre `play.html?sala=CÓDIGO`) y escriben su nombre. Para moverse, ponen el dedo en cualquier parte de la sala y lo arrastran: aparece un joystick. En el ordenador también valen las flechas o WASD.
- No hace falta estar en la misma wifi: funciona con datos móviles, con wifi o mezclando (solo hace falta internet).
- No cierres ni recargues la pantalla principal durante la partida: la partida vive en ella. Si se recarga, mantiene el mismo código de sala y los móviles se reconectan solos, pero la partida empieza de cero.

Opciones en la URL de la pantalla principal:

| Parámetro | Ejemplo | Qué hace |
|---|---|---|
| `segundos` | `?segundos=20` | Segundos de cada pregunta (15 por defecto) |
| `sala` | `?sala=ABCDE` | Forzar un código de sala concreto |
| `broker` | `?broker=wss://mi-servidor/mqtt` | Usar un servidor MQTT propio en lugar de los públicos |

## Probarlo en local

```bash
npm start   # sirve docs/ en http://localhost:8080
```

## Sonido

Pitidos en los últimos 4 segundos, bocina al acabar, el suelo que se abre y la caída al foso. Se generan en el
navegador (no hay archivos de audio). En iPhone el sonido empieza tras tocar la pantalla una vez. El botón 🔊
de arriba lo silencia.

## Preguntas

Las de serie son de cultura general sobre IA y, sobre todo, de las funciones de Microsoft 365 Copilot.

Edita `docs/questions.json`:

```json
{
  "text": "¿Cuántos lados tiene un hexágono?",
  "options": { "A": "5", "B": "8", "C": "6", "D": "7" },
  "answer": "C"
}
```

Las respuestas están en ese archivo público, y los mensajes de la partida (nombres y posiciones) pasan por un servidor público: no metas datos sensibles. Para un juego entre amigos no importa.
