# La Sala

Juego de preguntas para jugar en grupo con el móvil. Cada persona escanea un QR, entra en la sala y aparece como un avatar pixelado en el centro. Cuando el administrador empieza, sale una pregunta con cuenta atrás y cada jugador se mueve a la esquina **A, B, C o D**. Al acabar el tiempo se abre el suelo: quien está en el centro o en una esquina equivocada cae al foso y queda eliminado.

## Arrancar

```bash
npm install
npm start
```

La consola muestra dos enlaces:

- **Pantalla del administrador**: `http://localhost:3000/host?key=XXXXXX`. Ábrela en el ordenador conectado al proyector. Muestra la sala, el QR y los botones.
- **Enlace para jugadores**: el mismo que codifica el QR (`http://<ip-del-ordenador>:3000/play`).

Los móviles tienen que estar en la misma red wifi que el ordenador. Si la detección de la IP falla, o si publicas el juego en internet, indica la dirección a mano:

```bash
PUBLIC_URL=https://mi-dominio.com npm start
```

## Opciones

| Variable | Por defecto | Qué hace |
|---|---|---|
| `PORT` | `3000` | Puerto del servidor |
| `ADMIN_KEY` | aleatoria | Clave de la pantalla del administrador |
| `QUESTION_SECONDS` | `10` | Segundos de cada pregunta |
| `PUBLIC_URL` | IP local | Dirección que va en el QR |

## Cómo se juega

1. Los jugadores escanean el QR y escriben su nombre; se les crea un avatar.
2. El administrador pulsa **EMPEZAR** (o la barra espaciadora).
3. Durante la cuenta atrás cada jugador elige A, B, C o D en el móvil y su avatar camina a esa esquina.
4. Al acabar el tiempo se abre el suelo: el centro y las esquinas incorrectas caen al foso.
5. Si nadie acierta, se salvan todos en esa ronda.
6. **SIGUIENTE PREGUNTA** para seguir. La partida termina cuando se acaban las preguntas o queda una sola persona en pie.

## Preguntas

Edita `questions.json` (y reinicia el servidor):

```json
{
  "text": "¿Cuántos lados tiene un hexágono?",
  "options": { "A": "5", "B": "8", "C": "6", "D": "7" },
  "answer": "C"
}
```
