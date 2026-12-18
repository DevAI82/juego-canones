# Puzzles de defensa y de ataque

**Fecha:** 2026-12-18 · **Estado:** diseño aprobado por el usuario en la conversación («sí, me encaja, adelante») y hecho el mismo día: veinte puzzles, cinco tableros con su dibujo, la pantalla y el menú. Nadie de la familia los ha jugado aún: la dificultad es la que dice el programa que los comprueba (§3), no la que dirá un niño de 8 años. El tutorial, la otra idea del mismo día, va aparte y después (así puede explicar también los puzzles).

## 1. Lo que pidió el usuario

> «puzzles y el tutorial»

Y a mis preguntas contestó:

| Pregunta | Su respuesta |
|---|---|
| ¿Qué tipo de reto? | **Puzzles de defensa y de ataque.** |
| ¿Cómo se juega? | **Planear y mirar:** se colocan las piezas con calma, sin reloj, se pulsa «Probar» y se ve qué pasa sin poder tocar nada. Si falla, se recoloca y se prueba otra vez. |
| ¿Para quién? | **Para toda la familia:** una escalera; los primeros los resuelve un niño de 8 años, los últimos cuestan a un adulto. Con estrellas por gastar menos. |
| ¿Dónde ocurren? | **Tableros pequeños propios**, que caben enteros en pantalla. |
| ¿Cuántos? | **Más de 10** (primera versión: 10 de defensa y 10 de ataque). |

## 2. Cómo es

- **Menú:** «¿Cómo quieres jugar?» → «Puzzles» → la lista, en dos colecciones (Defensa, Ataque), cada puzzle con su número, su nombre y sus estrellas. En solitario, en el propio navegador: funciona también en la web publicada y en la página del servidor de casa (como el duelo contra el ordenador, sin tocar la partida de la casa).
- **Defensa:** el tablero, su carretera y la lista de lo que va a venir. Unas piezas contadas (torres de los tres tipos, muros) que se colocan en los huecos del tablero. «Probar»: la oleada entra; se gana si **no llega nadie a la base**.
- **Ataque:** la defensa ya está montada y se ve el alcance de sus torres. Unas unidades contadas (no dinero: ver §4), de las que se elige **cuáles salen, en qué orden** y **por qué entrada**, y en algunos puzzles una pieza «Esperar» que deja un hueco de 3 s en la fila. «Probar»: el ejército avanza solo; se gana si **entran en la base las unidades que pide el reto**.
- **Si falla:** lo colocado se queda como estaba; se retoca y se prueba otra vez, sin límite.
- **Estrellas:** una por resolverlo, dos y tres por resolverlo gastando menos (en dinero del juego: lo que valen las piezas usadas).
- **Pista:** enseña una pieza de la solución cada vez que se pulsa.
- **Progreso:** se guarda en cada aparato (como el perfil del duelo). Un puzzle se abre cuando quedan menos de dos sin resolver antes que él en su colección: uno que se resista no cierra el resto.

## 3. Cómo está hecho

- **El motor de la defensa, sin azar.** Las torres, las unidades y sus números son los del juego (`tower.js`, `enemy.js`, los tiros de `simulate.js`): lo que se aprende vale luego en una partida. Lo que en el juego va al azar (velocidad de cada unidad, carril, camino) aquí es fijo, y la prueba avanza a paso fijo (1/60 s): la misma colocación da siempre el mismo resultado. El juego normal no cambia: `puzzle.js` usa las piezas exportadas, sin tocar `stepSimulation`.
- **Un ataque es la misma simulación con los papeles cambiados:** las torres las pone el puzzle y la «oleada» la hace el jugador.
- **Tableros:** cinco niveles pequeños (800 × 500) en `puzzleBoards.js` -- La curva, La herradura, Dos caminos, El zigzag, El cruce --, con la misma forma que un nivel (`levelData` los encuentra por su clave), sus huecos para torres y sus sitios para muros. Se dibujan tan grandes como caben bajo una franja con el enunciado (`main.js`, `puzzleView`). Su dibujo se hace con el mismo sistema de los mapas: `node tools/blender/maps/dump_board.mjs <clave> <json>`, `python tools/blender/maps/puzzle_layout.py <json> <dir>` (el prado del nivel 1, con una estación distinta en cada tablero y una rotonda de losas en la base), `blender ... build_map.py -- <dir> <clave> render 96 2` y `pack_map.py <dir> game/assets <clave>`. Si se mueve una carretera, un hueco o un sitio de muro, hay que volver a dibujar ese tablero.
- **Comprobados por programa:** `tools/puzzle/solve.mjs` prueba todas las colocaciones posibles de un puzzle y dice cuántas lo resuelven y con cuánto gasto: de ahí salen las estrellas. Las pruebas del proyecto exigen de cada puzzle que su solución guardada gane (también con las unidades un 7 % más duras o más blandas, para que un navegador que redondee distinto no cambie el resultado) y que no hacer nada pierda.
- **En pantalla:** `puzzleSession.js` (sin pantalla, con pruebas) es un puzzle que se está jugando: el plan, la pieza en la mano, las pistas, la prueba en marcha y su resultado. `puzzleScreen.js` lo pone en pantalla y tiene el cuadro para sí mientras dura, como el duelo (`main.js`: `puzzling()`, y el dibujo de la defensa sacado a `drawDefenceWorld`, que usan los dos); sus botones van en el panel de la tienda del ataque y el resultado en `#puzzle-result`. `puzzleProgress.js` guarda las estrellas (`td_puzzles`).
- **Para hacer o cambiar puzzles:** `tools/puzzle/probe.mjs` (qué aguanta una torre en cada hueco), `trace.mjs` (qué pasa en una prueba, paso a paso), `search.mjs` (busca al azar ataques con pocas soluciones) y `solve.mjs` (el que manda: `node tools/puzzle/solve.mjs game [ids]`).

## 4. Decisiones mías (para confirmar o cambiar)

| Decisión | Por qué | Si no es lo que se quería |
|---|---|---|
| En un ataque todo el ejército entra por **una** entrada y sale en fila, una unidad por segundo. | Así el puzzle es «qué compro, en qué orden y por dónde», que se entiende de un vistazo. | Dejar elegir entrada y pausa por unidad: más profundo y más lioso. |
| Los muros solo se ponen en sitios marcados del tablero. | Un muro en cualquier casilla da miles de colocaciones: imposible de comprobar y de dar pistas. | Muros libres en los puzzles difíciles. |
| Las estrellas van por dinero gastado, no por tiempo ni por vidas. | Es lo que se dijo («gastando menos») y no depende de la suerte. | Añadir otra medida. |
| Los soldados van por la carretera, como en el nivel 4. | Campo a través eligen camino al azar. | — |
| No hay mejoras de torres ni de unidades que comprar. | Primera versión: ya hay bastante que pensar con tipo, sitio y orden. | Puzzles con una mejora como pieza. |
| **En un ataque no hay dinero: hay unas unidades contadas**, y las estrellas van por lo que valen las que se usan. (El diseño decía «un dinero justo».) | Las torres del juego son fuertes: con dinero libre casi ningún ataque pequeño tenía solución, o tenía cientos. Con unidades contadas el programa puede probarlas todas. | Ataques «con 100 $ compra lo que quieras»: habría que buscarlos de nuevo uno a uno. |
| **La pieza «Esperar»** (un hueco de 3 s en la fila; gratis; las que dé el puzzle). No estaba en el diseño. | Sin ella no se puede hacer lo más bonito de un ataque: mandar el tanque delante para que las torres le disparen a él y que los soldados pasen mientras. | Quitarla: cinco de los diez ataques (5, 6, 8, 9, 10) habría que rehacerlos. |
| Un muro son tres bloques que cortan la carretera en un sitio marcado, y vale 45 $. | Es el muro del juego (15 $ el bloque), entero. | — |
| Las tres estrellas son **el gasto más bajo que existe**, hallado por el programa. | Así «tres estrellas» quiere decir «no se puede hacer mejor», y el juego lo dice. | Si resulta frustrante, bajar el listón de las tres estrellas en `puzzles.js` (`stars`). |
| **La pista no cuesta nada** y, pulsada varias veces, acaba enseñando la solución entera (que da tres estrellas). | Jugando con un niño vale más no atascarse que guardar el mérito. | Que un puzzle resuelto con pistas dé una estrella menos. |
| Una prueba dura como mucho 150 s; si entonces no ha pasado nada decisivo, no ha salido. | Que una prueba no pueda quedarse sin acabar. | — |
| El cuadro del resultado sale 0,7 s después del final. | Para ver el último disparo. | — |
| Jugando un puzzle desde la página del servidor de casa, **la partida de la casa sigue su curso** (no se pausa), como pasa con el duelo contra el ordenador. | Es lo que ya hacía el duelo; pausarla afectaría a los demás jugadores. | Pausarla si quien entra al puzzle es el único conectado. |

## 5. Qué no entra de momento

Editor de puzzles, puzzles entre dos jugadores, clasificación en línea.

## 6. Lo que queda por mirar

- Probado en el ordenador (panel de pruebas: lista, un puzzle de defensa y uno de ataque, pista, derrota, victoria, estrellas guardadas, volver al menú y a una partida normal, también en la página del servidor de pruebas). **No probado en un móvil**: en vertical el panel va en una tira bajo el tablero y no lo he visto.
- Las cinco «estaciones» de los tableros se distinguen poco: cambian el tono del prado y los árboles, no el paisaje.
- En una pantalla casi cuadrada el juego entero se estira (lo hace con todos los modos) y los huecos redondos se ven ovalados.
- Las unidades se ven más grandes que en el juego (el tablero es pequeño y se amplía): a propósito, pero en El zigzag una columna de tanques tapa bastante.
- Las soluciones se han comprobado con el motor de Chrome y con Node (el mismo). El margen del 7 % es para los demás navegadores, donde no se ha probado.
