# Duelo musical y Duelo Matemático para hasta cuatro jugadores

**Fecha:** 2026-11-29 · **Estado:** hecho y probado en el navegador de pruebas; sin publicar (GitHub y Vercel, cuando lo diga el usuario). Es parte de las dos pruebas (`2026-11-25-duelo-musical-prueba.md`, `2026-11-26-duelo-matematico-prueba.md`).

## 1. Lo que pidió el usuario

> «¿Puedes hacer que en el duelo musical y duelo matemática puedan jugar hasta 4 jugadores de manera simultánea? Al pulsar el juego debería salir la opción de elegir el número de jugadores y poder elegir si queremos ser CPU o Humano. También me gustaría poder elegir el nivel de dificultad de cada CPU: fácil, medio, difícil. El sistema de golpes habría que repartirlo según el más lento o el que más falla.»

Y a mis tres preguntas contestó:

| Pregunta | Su respuesta |
|---|---|
| ¿Cómo se reparten los golpes? | **Fallo propio + al que peor va**: quien falla recibe la descarga de los demás; con racha, tu ejército dispara al rival que más falla (a igualdad, al más lento). |
| ¿Quién gana? | **Todos contra todos**: gana el asalto el último ejército en pie (o el que más ejército conserva al acabar el tiempo); el duelo, el primero con tres asaltos. |
| ¿Dónde juegan varias personas? | **Cada una en su aparato** (servidor de casa) **y también dos en el mismo teclado** (Duelo Matemático, pantalla partida). |

## 2. Cómo quedó

- **Menú «¿Quién juega?»**: al pulsar Duelo musical o Duelo matemático se elige 2, 3 o 4 jugadores y, para cada uno, Humano o CPU; cada CPU con su nivel (fácil, medio, difícil). Una línea dice cómo se va a jugar esa combinación.
- **Una persona contra 1–3 CPU**: en el propio navegador, también en la web publicada.
- **Varias personas, cada una en su aparato**: en la página del servidor de casa (`node server.js`); quien la crea espera, los demás abren la misma dirección y se unen. Cada uno ve su ejército a la izquierda y a los rivales en filas a la derecha, cada uno de un color (rojo, verde, dorado) y con su nombre.
- **Dos personas en el mismo teclado** (solo Duelo Matemático, con o sin CPU además): compran por turnos («Jugador 1: elige tu ejército…», luego Jugador 2) y pelean a la vez con el carril partido en dos: cada uno su operación y sus cuatro respuestas. **Jugador 1: teclas 1 2 3 4. Jugador 2: teclas 7 8 9 0 o el teclado numérico** (también vale tocar la respuesta). En la web publicada es la única forma de jugar dos; en casa el menú pregunta «¿Dónde?»: cada uno en su aparato o los dos en este teclado.
- **Golpes**: un fallo trae **una** descarga repartida entre los ejércitos que siguen en pie (cada uno dispara a 1/n de fuerza: con tres rivales no se recibe el triple). En el Duelo Matemático, con racha (3 seguidas) tu ejército dispara al **rival que peor va**: el que más ha fallado en el asalto; a igualdad, el que más tarda en acertar.
- **Eliminados**: quien se queda sin ejército está fuera del asalto (no le bajan teclas ni preguntas) y los demás siguen; vuelve en el siguiente.
- **Marcador, estadísticas y resultado** con una columna por jugador, por su nombre («Jugador N», «CPU fácil/medio/difícil»).

## 3. Decisiones mías (para confirmar o cambiar)

| Decisión | Por qué | Si no es lo que se quería |
|---|---|---|
| Niveles de CPU: fácil acierta el 60 % y tarda del 45 al 85 % del tiempo de la pregunta; medio 76 % y 30–70 %; difícil 92 % y 15–45 % (`CPU_LEVELS`). Compran ejército como la máquina de grado 1, 2 y 3. | Primeras cifras; nadie ha jugado contra ellas. | Cambiar tres números. |
| Todos empiezan con el mismo dinero, sea cual sea el nivel. | El nivel es lo bien que juega, no con cuánto. | Un número por nivel. |
| La descarga por fallo se reparte (1/n cada atacante) y la recarga es por víctima: dos que fallan a la vez reciben los dos. | Que fallar con tres rivales no mate tres veces más rápido. | Un factor. |
| Dos en un teclado **solo en el Duelo Matemático**. | El musical usa siete teclas por jugador: no caben dos veces en un teclado. | Habría que diseñar un reparto de teclas para el musical. |
| En el mismo teclado cada jugador tiene **operaciones distintas** (del mismo nivel). En aparatos separados son las mismas para todos. | Sentados juntos y con la misma pregunta, bastaría pulsar lo que pulsa el otro. | `apart` en `createMusicalDuel`. |
| En el mismo teclado se compra por turnos y el segundo ve el ejército del primero ya comprado en el marcador (no en la arena). | Una sola pantalla. | — |
| En el mismo teclado no hay temblor rojo de pantalla al fallar ni cartel «victoria/derrota»: «Asalto para Jugador N», «¡Gana Jugador N!». | La pantalla es de los dos. | — |
| Los eliminados esperan al siguiente asalto mirando. | Es lo que dice «último en pie». | — |
| Estas partidas siguen sin contar para la liga ni dar experiencia. | Son las pruebas. | — |

## 4. Piezas

- `js/duel.js`: lados `left`, `right`, `third`, `fourth` (`sidesOf`, `createDuelState({ players })`), y `settleFight` entre N.
- `js/duelRhythm.js`: reglas para N (`volley`, `worstRival`, `CPU_LEVELS`, `apart`).
- `js/duelParty.js` (puro): quién juega (`partySetup`, `partyPlan`, `canShare`, `humansFirst`, `cpusShop`, nombres y orden).
- `js/duelPartyDraw.js`, `js/duelStage.js`, `js/duelQuizDraw.js` (`drawQuizShared`, `SHARED_KEYS`): la pantalla.
- `js/host.js`, `js/duelNet.js` (`seenFrom`): varios aparatos.
- `js/menu.js`, `index.html`, `duel.css`: el menú.

## 5. Comprobado y sin comprobar

Comprobado: 624 pruebas automáticas; en el navegador de pruebas, una partida de 1 humano + 3 CPU, otra de dos pestañas en el servidor de pruebas (cada una ve su ejército a la izquierda), y una de dos en el mismo teclado + 1 CPU hasta el resultado y la revancha (teclas 1–4, 7–0 y teclado numérico).

Asaltos simulados solo con CPU (30 por caso): en el Duelo Matemático, con 3 o 4 jugadores duran de 2 min 50 s a 3 min de media (muchos llegan al tiempo) y el primer eliminado cae hacia 1 min 20 s – 1 min 50 s; en una mezcla fácil+medio+difícil+difícil ganan los difíciles 27 de 30. En el musical duran de 45 s a 1 min 50 s, como ya pasaba con dos.

Sin comprobar: móviles de verdad con 3–4 jugadores, el sonido, y sobre todo **el equilibrio con personas** (si el eliminado espera demasiado, si los niveles de CPU son los adecuados para un niño de 8 años).
