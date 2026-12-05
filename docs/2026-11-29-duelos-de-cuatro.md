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

## 6. El Duelo de siempre, también para cuatro (2026-11-29, tarde)

> «En el modo duelo quiero que también se puedan elegir hasta 4 jugadores, todos contra todos, igual que en duelo matemático y musical... que se pueda elegir el nivel de la cpu.»

Hecho y probado en el navegador de pruebas; sin publicar. No hice preguntas: las tres respuestas de arriba valen aquí (todos contra todos, último en pie, cada persona en su aparato).

### Cómo quedó

- **Menú**: «Duelo» pregunta ahora «¿Cómo quieres jugar?»: **Todos contra todos** (lo nuevo) o **Liga** (el duelo contra la máquina de tu liga, con tu perfil, igual que estaba). En casa sigue además «Otro jugador».
- **Todos contra todos** abre el mismo «¿Quién juega?» de los otros duelos: 2, 3 o 4 jugadores, Humano o CPU, nivel de cada CPU, y además la **arena** (las cinco, o al azar).
- **El campo**: con 3 o 4 cada ejército tiene **su propia zona**, con su color (azul, rojo, verde, dorado) y su nombre: cuatro en las esquinas de un cuadrado, tres en las de un triángulo. Se compra y se coloca como siempre, dentro de la zona de uno. Con 2 son las dos mitades de siempre.
- **La pelea** es la del duelo: cada unidad va a por el enemigo más cercano, sea de quien sea; gana el asalto el último ejército en pie (o el que más conserva al minuto); el duelo, el primero con tres.
- **Marcador y resultado** con una línea por jugador, por su nombre.
- **Varias personas**: cada una en su aparato, en el servidor de casa (la compra tiene reloj, como entre dos). **No hay dos en el mismo teclado** en este modo.

### Decisiones mías

| Decisión | Por qué | Si no es lo que se quería |
|---|---|---|
| La Liga se queda como está, aparte; «Todos contra todos» **no cuenta para la liga ni da experiencia**, y nadie usa sus puntos de habilidad. | Eligiendo el nivel de la CPU la liga se ganaría contra la fácil; y entre personas los puntos de cada perfil serían ventaja. | Decidir qué cuenta y cuándo. |
| El nivel de la CPU es cabeza **y dotación**: fácil compra sin mirar al rival y empieza con $80; media compra contra lo que ve, forma, $100 (como una persona); difícil hace todo eso mejor, $130 y 3 niveles de mejora gratis (`DUEL_LEVELS`). | Con el mismo dinero la difícil ganaba a la fácil 29 de 60: en este modo el ejército lo es todo. Con la dotación: en un triple fácil-media-difícil gana la difícil ~75 %, la media ~24 %, la fácil ~1 %. | Tres números por nivel. Contra personas nadie las ha probado: puede que la fácil sea demasiado fácil. |
| Zonas de 300×240 a 170 px unas de otras. | Caben 12 tanques en cualquier arena; nadie empieza a tiro salvo los lanzacohetes. | Dos números. |
| Con dos rivales igual de cerca: de cuatro, cada uno va primero a por el vecino de arriba o abajo (dos parejas); de tres, a por el siguiente en rueda, un sentido en un asalto y el otro en el siguiente. | Ejércitos iguales colocados en espejo tenían a todos los rivales «a la misma distancia», y al elegir siempre el primero de la lista dos ejércitos atacaban a uno y ninguno a otro: de 300 duelos entre cuatro iguales las esquinas ganaban 34, 70, 83 y 113. | — |
| La CPU forma mirando al centro, y su formación ya no depende de dónde aparecen las unidades al comprarlas. | Daba formaciones distintas en cada esquina (hasta 99 px) y las de abajo ganaban 186 de 300. | — |
| Una unidad alcanzada por dos ejércitos a la vez paga a cada uno su parte. | Cobraba todo el primero de la lista. | — |
| Sin dos personas en un teclado. | La compra del duelo es secreta y aquí además se coloca: en una sola pantalla el segundo vería al primero. | Se puede hacer por turnos, como en el Matemático, si se acepta eso. |

### Comprobado y sin comprobar

Comprobado: 638 pruebas; en el navegador, un duelo de 1 persona + 3 CPU entero (comprar, arrastrar dentro de la zona, que no deje fuera, cuatro asaltos, resultado, revancha), uno de tres, la Liga como estaba, y en el servidor de pruebas crear uno de 2 personas + 1 CPU (aviso de espera con la dirección).

Simulado (`node tools/duel/free_duels.mjs game`): los niveles quedan bien ordenados; entre cuatro CPU iguales las esquinas ganan parecido (71, 69, 86, 74 de 300 con media; 109, 122, 97, 72 de 400 con fácil).

**Límite conocido**: entre **tres** CPU iguales una posición llega a ganar el 40–45 % en vez del 33 % (163, 100 y 137 de 400 con fácil). El triángulo no cabe simétrico en una arena rectangular; lo reduje pero no lo quité. Con personas pesa menos que lo que cada uno compra y coloca.

Sin comprobar: tres o cuatro personas de verdad en sus aparatos, móviles (las zonas de esquina son más pequeñas para el dedo), y el equilibrio de los niveles contra personas.

## 7. Por equipos, y el color de cada jugador (2026-12-05)

> «El Duelo clásico también podríamos hacerlo de 4 jugadores? Todos contra todos o por equipos.» · «Y que puedes elegir los colores: azul, rojo, verde, amarillo de cada jugador.»

El todos contra todos ya estaba (§6). Lo nuevo, hecho y probado en el navegador de pruebas:

- **Por equipos**: en «¿Quién juega?» del Duelo hay una fila **Modo**: «Todos contra todos» o «Por equipos (2 contra 2)». Por equipos es de cuatro: **Equipo 1 = jugadores 1 y 3** (las dos zonas de la izquierda), **Equipo 2 = jugadores 2 y 4** (las de la derecha). Cada jugador compra y coloca su propio ejército con su propio dinero.
- Los aliados **no se disparan** (tampoco con la onda de los lanzacohetes). El asalto es del equipo que deja al otro sin ejércitos (o del que más conserva al minuto), aunque a uno de los dos aliados ya no le quede nada; el duelo, del primer equipo con tres asaltos. El premio del asalto es para los dos.
- En pantalla: la zona del aliado dice «· ALIADO», el marcador tiene dos líneas («Tu equipo» y «Equipo 2») y el resultado dice qué equipo gana.
- **Colores**: cada jugador tiene cuatro cuadritos (azul, rojo, verde, amarillo); el elegido pinta su zona, sus unidades, sus barras y su nombre. No puede haber dos iguales: si eliges el de otro, se intercambian. En casa todos ven los mismos colores, y la revancha los conserva.

### Decisiones mías

| Decisión | Por qué | Si no es lo que se quería |
|---|---|---|
| Equipos solo con cuatro, 2 contra 2, y fijos por puesto (1 y 3 contra 2 y 4). | Con tres sería 2 contra 1. Los puestos 1 y 3 son las dos zonas de un mismo lado del campo. | Dejar elegir equipo a cada jugador (permitiría 3 contra 1). |
| Equipos y colores solo en el Duelo clásico, no en el musical ni en el Matemático. | Es lo que se pidió; aquellos tienen otra pantalla y otras reglas de golpes. | Hacerlo allí aparte. |
| Los equipos se llaman «Equipo 1» y «Equipo 2», no por color. | El color es ya de cada jugador. | — |
| En el marcador cada equipo va del color de su primer jugador. | Una línea, un color. | Dos colores por línea. |
| La CPU compra contra lo que presentó el otro equipo; no se coordina con su aliado. | Lo sencillo. | — |

Comprobado: 646 pruebas (entre ellas un duelo por equipos entero en el servidor, con revancha); en el navegador, un 2 contra 2 de una persona y tres CPU con colores cambiados, hasta la victoria y hasta la derrota. Sin comprobar: dos personas aliadas en dos aparatos de verdad, y el equilibrio (un aliado CPU difícil pesa mucho).

## 8. La música del juego, y la Liga contra varias máquinas (2026-12-05, tarde)

> «Añade un botón rápido de silencio para apagar la música y añade al juego las músicas del duelo musical para que no siempre suene la misma melodía.» · «Quiero que también tenga un modo liga la opción de 4 jugadores.»

### Música

- La música de fondo ya no es una sola en bucle: son **ocho** (la de siempre y las siete canciones del duelo musical), una detrás de otra en orden barajado, sin repetir hasta que han sonado todas y nunca la misma dos veces seguidas (`js/playlist.js`, `js/audio.js`).
- **Botón ♪** junto al del altavoz: apaga y enciende **solo la música** (los efectos siguen). Es el mismo interruptor de Ajustes, así que se recuerda, y también calla las canciones del duelo musical. Apagado sale tachado en rojo. Se ve también sobre los menús (arriba a la derecha), que es donde antes se oye la música.
- El 🔊 sigue silenciando todo a la vez.
- Con un botón más, el marcador de un duelo de cuatro quedaba debajo de los botones: ahora se coloca entre el texto de la izquierda y los botones, y se encoge si no cabe (`duelUI.js`'s `scoreRowPlace`).

Decisiones mías: mismo volumen para todas (no puedo oírlas: puede que alguna del duelo suene más fuerte que la original); no hay botón de «siguiente canción».

### Liga contra dos o tres máquinas

Lo entendí así: que el duelo de **Liga** (el que cuenta para tu perfil) se pueda jugar también con hasta cuatro ejércitos. En la pantalla de la Liga hay una fila **Rivales: 1 · 2 · 3**:

- **1**: el duelo de liga de siempre, sin cambio alguno.
- **2 o 3**: todos contra todos, tú con tu perfil (dinero y puntos de habilidad) contra dos o tres máquinas del grado de esa liga, cada uno en su zona. **Cuenta para la liga**: experiencia por lo destruido, victoria de liga si ganas el duelo, ascenso con las mismas victorias.

Decisiones mías:

| Decisión | Por qué | Si no es lo que se quería |
|---|---|---|
| «Modo liga» = la Liga del perfil contra varias máquinas, no un torneo con tabla entre los cuatro jugadores. | Es lo que se llama «Liga» en el juego. | Si era un torneo con clasificación entre jugadores, es otra cosa por hacer. |
| Ganar un duelo a cuatro vale lo mismo que uno a dos para ascender, aunque es más difícil (y da más experiencia: hay más que destruir). | No inventar otra cuenta sin haberlo jugado. | Que valga más, o que baste quedar segundo. |
| Solo todos contra todos, no por equipos. | En liga un aliado máquina ganaría por uno. | — |
| Solo contra máquinas; entre personas sigue sin contar. | Como estaba. | — |

Comprobado: 652 pruebas; en el navegador, la rotación de las ocho canciones (sin sonido), el botón en partida y en el menú, y un duelo de liga contra tres máquinas hasta el resultado, con el perfil sumando experiencia y victoria. Sin comprobar: cómo suenan las canciones una tras otra (volumen), y lo difícil que es de verdad la liga contra tres.

### Más experiencia cuantos más rivales (2026-12-05, noche)

> «Quiero que cuantos más rivales hay más experiencia ganas.»

En la Liga, la experiencia del duelo se multiplica por los rivales a la vez: **×1 contra uno, ×1,5 contra dos, ×2 contra tres** (`duelProfile.js`'s `rivalsXp`, además del factor de la liga). La pantalla de la Liga lo dice al elegir rivales y el resultado lo muestra («+190 (×2 por 3 rivales)»). Las cifras son mías, sin haber jugado una carrera con ellas; una victoria sigue contando como una para ascender. Comprobado en el navegador: 95 de experiencia en bruto contra tres dieron 190.
