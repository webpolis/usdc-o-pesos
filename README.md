# ¿Dólares o pesos?

Una carrera entre tus dólares y la "bici" en pesos. El que llega más lejos es el que conviene.

**Sitio:** https://webpolis.github.io/usdc-o-pesos/

## Las pantallas

| | Pregunta | Qué se ve |
|---|---|---|
| **Hoy** | ¿Dólares o pesos? | La carrera. La bici avanza lo que rinden los pesos, ya descontados el cambio de ida y vuelta y lo que habrían rendido los USDC. La moneda avanza lo que sube el dólar, y se puede arrastrar. |
| **Dónde** | ¿Dónde rinde más? | Ranking de ARQ, Mercado Pago, Brubank y Bank of America; cuándo conviene traer los dólares de BofA; fondos de Brubank y un armador de recetas. |
| **Precios** | ¿Me alcanza para lo mismo? | Un changuito de 25 productos: los que se apagan son los que ya no comprás. |
| **Historia** | ¿Quién ganó antes? | Una carrera por semana durante el último año. |
| **Techo** | ¿Cuánto puede subir? | El dólar contra el techo de la banda del Banco Central. |

El botón **?** de cada pantalla explica cómo leerla, con los mismos dibujos (función `guia` en `assets/app.js`).

Celeste siempre es pesos, verde siempre es dólares y amarillo es quién gana.

## Archivos

- `assets/modelo.js`: datos y cuentas, sin interfaz.
- `assets/app.js`: lo que se ve y se toca.
- `scripts/snapshot.mjs`: baja todas las fuentes. GitHub Actions lo corre cada 2 horas y publica el resultado como `data/snapshot.json` (respaldo, históricos y lo que no tiene API).

## Fuentes

CriptoYa (USDC en ARQ), DolarApi (mayorista, MEP, CCL, blue), ArgentinaDatos (fondos de la CNV, INDEC, REM del BCRA, históricos), ComparaTasas (Brubank Cuenta Max) y BLS (inflación de EE.UU.).

## Supuestos

- El techo parte del valor publicado para el 31/12/2026 ($2.032,88) y cada mes se mueve con la inflación de dos meses antes. Constante `BANDA` en `assets/modelo.js`.
- Cuenta Max: lo que pasa el tope se cuenta como si no rindiera.
- Los ajíes de los fondos son una lectura propia del tipo de fondo (0 mercado de dinero, 1 renta fija, 2 mixta y otros, 3 acciones), no una calificación de Brubank.
- ARQ indica que su cuenta remunerada en dólares no está disponible en Argentina; la tasa (2%) se puede cambiar en los ajustes.
- Las tasas en pesos son lo que rindió cada lugar en los últimos 7 días.

Si GitHub pausa el workflow por 60 días sin actividad en el repo, se reactiva desde la pestaña *Actions*.

No es un consejo financiero. Íconos de [Lucide](https://lucide.dev) (ISC).
