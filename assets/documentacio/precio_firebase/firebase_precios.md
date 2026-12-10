# Coste de Firebase Storage con 5 MB almacenados

Actualmente, con unos **5 MB almacenados** en el bucket de Firebase y **muy poco tráfico**, el coste es prácticamente **0 € al mes**.

## Coste aproximado del almacenamiento

Un bucket de Firebase utiliza Google Cloud Storage. El precio habitual para almacenamiento estándar regional suele estar alrededor de:

- 0,020 € – 0,025 € por GB al mes

Cálculo para 5 MB:

```text
5 MB = 0,005 GB

0,005 GB × 0,02 €/GB ≈ 0,0001 €/mes
```

Resultado:

```text
Coste mensual ≈ 0,0001 €
```

En la práctica, la factura aparecerá como:

```text
Almacenamiento ≈ 0,00 €
```

## Ejemplos de coste por almacenamiento

| Datos almacenados | Coste mensual aproximado |
|------------------|-------------------------|
| 5 MB | 0,0001 € |
| 100 MB | 0,002 € |
| 1 GB | 0,02 € |
| 10 GB | 0,20 € |
| 100 GB | 2 € |
| 1 TB | 20 € |

## Cuándo podrían aparecer costes relevantes

El almacenamiento suele ser el menor de los gastos. Antes de preocuparse por los GB almacenados, normalmente generan más coste:

### 1. Descargas (Network Egress)

Si los usuarios descargan muchos PDFs, imágenes o vídeos.

Ejemplos:

- 1 GB descargado → coste casi despreciable.
- 100 GB descargados → varios euros.
- 1 TB descargado → coste significativo.

### 2. Operaciones sobre el bucket

En la tabla aparecen:

- Regional Standard Class A Operations
- Regional Standard Class B Operations

Estas corresponden a:

- Subidas de archivos.
- Creación de objetos.
- Listados de carpetas.
- Lecturas y consultas.

Con poco uso las primeras miles de operaciones suelen ser irrelevantes económicamente.

### 3. Cloud Functions

Si existen funciones que se ejecutan al subir o descargar archivos, también pueden generar costes adicionales.

## Conclusión

Con la situación actual:

```text
Almacenamiento: 5 MB
Tráfico: Muy bajo
Operaciones: Muy pocas
```

El coste esperado es:

```text
Almacenamiento ≈ 0,00 €
Operaciones ≈ 0,00 €
Tráfico ≈ 0,00 €

TOTAL ≈ 0,00 €/mes
```

No empezarás a notar cargos significativos hasta que tengas decenas o cientos de GB almacenados, o un volumen importante de descargas.