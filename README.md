# ¿USDC o pesos?

Dashboard para decidir si conviene dejar los **USDC en ARQ** (o los **USD en Bank of America**) o pasarlos a **pesos** en Mercado Pago, ARQ Pesos o Brubank (Cuenta Max o el FCI SBS Ahorro Pesos), con cotizaciones, tasas, expectativas del REM, techo de la banda cambiaria e inflación (Argentina y EE.UU.) en vivo.

**Sitio:** https://webpolis.github.io/usdc-o-pesos/

## Qué responde

- **Veredicto** para el horizonte elegido (7 a 365 días) y el escenario de dólar elegido.
- **La regla**: hasta qué suba mensual del dólar le gana pasar a pesos (punto de equilibrio, con el spread de compra/venta incluido).
- **Escenarios**: REM del BCRA, ritmo del último mes / 3 meses / 12 meses, techo de la banda (peor caso con bandas), dólar quieto y tu propia estimación.
- **Bank of America**: dejarlos ahí, pasarlos a ARQ (ACH US$ 3) y quedarte en USDC, o pasarlos a pesos; cuántos días tarda en pagarse el costo del ACH.
- **Inflación**: rendimiento real de cada opción medido en poder de compra en Argentina (INDEC + REM) y en EE.UU. (CPI del BLS), y la foto de los últimos 12 meses ("inflación en dólares").
- **Brubank**: Cuenta Max (con su tope remunerado), los fondos de SBS Asset Management que distribuye Brubank medidos en dólares, y un armador de recetas para cargar los porcentajes que muestra la app.
- **Histórico**: en qué ventanas del último año pasar a pesos le ganó a quedarse en USDC.

## Fuentes

| Dato | Fuente |
|---|---|
| USDC/ARS en ARQ (`dolarapp`) y otros exchanges | [CriptoYa](https://criptoya.com/) |
| Oficial, MEP, CCL, mayorista, blue, cripto | [DolarApi](https://dolarapi.com/) |
| Rendimiento Mercado Pago (Mercado Fondo clase A) y ARQ Pesos (MegaQM Pesos) | [ArgentinaDatos](https://argentinadatos.com/) (CNV) |
| Fondos SBS (los de Brubank) | ArgentinaDatos (CNV) |
| Brubank Cuenta Max (tasa y tope) | [ComparaTasas](https://comparatasas.ar/), leído por el workflow |
| Inflación mensual | INDEC vía ArgentinaDatos |
| Expectativas de inflación y tipo de cambio | REM del BCRA vía ArgentinaDatos |
| Inflación EE.UU. | BLS (CPI-U), con FRED como respaldo |
| Históricos dólar cripto / mayorista / cuotaparte MP | ArgentinaDatos |

El navegador consulta las APIs directamente (todas permiten CORS). Un workflow de GitHub Actions (`.github/workflows/pages.yml`) corre cada 2 horas: baja todo con `scripts/snapshot.mjs`, guarda `data/snapshot.json` (respaldo + series históricas + CPI de EE.UU.) y publica el sitio en GitHub Pages.

## Supuestos

- El techo de la banda parte del valor publicado para el 31/12/2026 ($2.032,88) y se ajusta cada mes por la inflación de dos meses antes (INDEC; REM para meses sin dato). Constante `BANDA` en `assets/app.js`.
- Según el centro de ayuda de ARQ (2/12/2026), la Cuenta Remunerada en USDs no está disponible para residentes en Argentina: la tasa del USDC es editable (2% por defecto).
- Las TNA de los fondos money market son lo que rindieron en los últimos 7 días; no están garantizadas.

> Nota: GitHub desactiva los workflows programados de repos públicos tras 60 días sin actividad. Si eso pasa, el sitio sigue funcionando con datos en vivo; para reactivar el respaldo, entrá a *Actions* y habilitá el workflow.

No es asesoramiento financiero.

## Desarrollo local

```bash
node scripts/snapshot.mjs data/snapshot.json   # opcional: respaldo local
python3 -m http.server 8000                    # y abrir http://localhost:8000
```
