# Puzzles de defensa y de ataque

**Fecha:** 2026-12-18 · **Estado:** diseño aprobado por el usuario en la conversación («sí, me encaja, adelante»). El tutorial, la otra idea del mismo día, va aparte y después (así puede explicar también los puzzles).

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
- **Ataque:** la defensa ya está montada y se ve el alcance de sus torres. Un dinero justo para comprar unidades, elegir **el orden en que salen** y **por qué entrada**. «Probar»: el ejército avanza solo; se gana si **entran en la base las unidades que pide el reto**.
- **Si falla:** lo colocado se queda como estaba; se retoca y se prueba otra vez, sin límite.
- **Estrellas:** una por resolverlo, dos y tres por resolverlo gastando menos (en dinero del juego: lo que valen las piezas usadas).
- **Pista:** enseña una pieza de la solución cada vez que se pulsa.
- **Progreso:** se guarda en cada aparato (como el perfil del duelo). Un puzzle se abre cuando quedan menos de dos sin resolver antes que él en su colección: uno que se resista no cierra el resto.

## 3. Cómo está hecho

- **El motor de la defensa, sin azar.** Las torres, las unidades y sus números son los del juego (`tower.js`, `enemy.js`, los tiros de `simulate.js`): lo que se aprende vale luego en una partida. Lo que en el juego va al azar (velocidad de cada unidad, carril, camino) aquí es fijo, y la prueba avanza a paso fijo (1/60 s): la misma colocación da siempre el mismo resultado. El juego normal no cambia: `puzzle.js` usa las piezas exportadas, sin tocar `stepSimulation`.
- **Un ataque es la misma simulación con los papeles cambiados:** las torres las pone el puzzle y la «oleada» la hace el jugador.
- **Tableros:** niveles pequeños (800 × 500, dibujados a 1,5) en `puzzleBoards.js`, con la misma forma que un nivel (`levelData` los encuentra por su clave), sus huecos para torres y sus sitios para muros. Su dibujo se hace con el mismo sistema de los mapas (suelo pintado y Blender).
- **Comprobados por programa:** `tools/puzzle/solve.mjs` prueba todas las colocaciones posibles de un puzzle y dice cuántas lo resuelven y con cuánto gasto: de ahí salen las estrellas. Las pruebas del proyecto exigen de cada puzzle que su solución guardada gane (también con las unidades un 7 % más duras o más blandas, para que un navegador que redondee distinto no cambie el resultado) y que no hacer nada pierda.
- **En pantalla:** `puzzleScreen.js` tiene el cuadro para sí mientras dura, como el duelo (`main.js` le pasa el dibujo del tablero); sus botones van en el panel de la tienda del ataque.

## 4. Decisiones mías (para confirmar o cambiar)

| Decisión | Por qué | Si no es lo que se quería |
|---|---|---|
| En un ataque todo el ejército entra por **una** entrada y sale en fila, una unidad por segundo. | Así el puzzle es «qué compro, en qué orden y por dónde», que se entiende de un vistazo. | Dejar elegir entrada y pausa por unidad: más profundo y más lioso. |
| Los muros solo se ponen en sitios marcados del tablero. | Un muro en cualquier casilla da miles de colocaciones: imposible de comprobar y de dar pistas. | Muros libres en los puzzles difíciles. |
| Las estrellas van por dinero gastado, no por tiempo ni por vidas. | Es lo que se dijo («gastando menos») y no depende de la suerte. | Añadir otra medida. |
| Los soldados van por la carretera, como en el nivel 4. | Campo a través eligen camino al azar. | — |
| No hay mejoras de torres ni de unidades que comprar. | Primera versión: ya hay bastante que pensar con tipo, sitio y orden. | Puzzles con una mejora como pieza. |

## 5. Qué no entra de momento

Editor de puzzles, puzzles entre dos jugadores, clasificación en línea.
