# Diseño: opciones y limpieza automática de categorías

## Intención

En Productos, mostrar las categorías existentes para facilitar agregar productos a una categoría compartida y retirar una categoría automáticamente solo cuando ningún producto la use.

## Alcance y reglas

- El campo de categoría mostrará un selector con las categorías de esa área y una opción explícita para crear una nueva.
- Se podrán seguir creando categorías nuevas; editar un producto mostrará su categoría actual.
- Una categoría cuenta como usada mientras exista cualquier producto que la referencie, incluso si está archivado. Archivar no borra el producto ni vacía su categoría.
- Al cambiar o eliminar un producto, la base de datos comprobará si la categoría anterior sigue referenciada. Solo si no existe ninguna referencia eliminará la categoría. La clave foránea seguirá impidiendo borrar categorías con productos asociados.
- Se limpiarán una sola vez las categorías que ya estén vacías. No se borrarán productos, cierres ni historial.
- Las categorías continúan separadas por área.

## Enfoques considerados

1. Filtrar categorías vacías solo en la pantalla: menos cambios, pero deja registros vacíos en la base de datos y no garantiza la limpieza.
2. Selector en la pantalla más limpieza en la base de datos al quedar sin productos: elegido porque hace visibles las opciones y garantiza que la regla se cumpla aunque cambie el cliente.

## Restricciones y validación

- Respetar RLS existente por área; la limpieza se ejecutará dentro de la operación que cambia o elimina el producto.
- Verificar que cambiar la categoría del último producto retire solo la categoría anterior; si queda otro producto (activo o archivado), debe conservarse.
- Verificar que archivar un producto no elimine su categoría y que crear/editar con una categoría existente reutilice su ID.
- La migración de Supabase debe aplicarse antes de que la limpieza automática esté activa en producción.

## Fuera de alcance

- Eliminar productos, sus registros históricos o categorías que todavía tengan productos.
- Cambiar nombres, ordenar categorías o permitir administrar categorías desde una pantalla independiente.
