# Inventarios Etiopia

Aplicacion movil para inventarios diarios de cocina, bar y meseros. Construida con Next.js App Router, TypeScript, Tailwind, Supabase y Vercel.

## Instalacion local

Requisitos: Node.js 20 o superior y una cuenta de Supabase.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Abre `http://localhost:3000`.

## Variables de entorno

Configura `.env.local` con:

- `NEXT_PUBLIC_SUPABASE_URL`: URL del proyecto Supabase.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: clave publicable del proyecto.
- `SUPABASE_SERVICE_ROLE_KEY`: clave de servicio, solo en servidor. Nunca la prefije con `NEXT_PUBLIC_`.

Los archivos `.env*` estan excluidos de Git. No copie contrasenas ni claves en codigo o migraciones.

## Configuracion de Supabase

1. Crea un proyecto.
2. En Authentication > Providers desactiva registro publico.
3. Aplica las migraciones de `supabase/migrations` desde el SQL Editor o con Supabase CLI.
4. Crea el primer usuario desde Authentication > Users.
5. Agrega su perfil en `public.profiles` con el rol `admin` y `active = true`. Usa el mismo UUID del usuario.
6. En Authentication > MFA activa o exige MFA para el administrador.
7. Configura la URL del sitio y los redirect URLs permitidos.

Ejemplo para el perfil administrador:

```sql
insert into public.profiles (id, name, role, active)
values ('UUID_DEL_USUARIO_AUTH', 'Administrador', 'admin', true)
on conflict (id) do update
set name = excluded.name, role = excluded.role, active = true;
```

La aplicacion crea perfiles basicos por medio del trigger, pero solo el panel administrativo puede cambiar roles desde `raw_app_meta_data` y la tabla protegida por RLS.

## Pruebas

```bash
npm run test
npm run lint
npm run build
```

Las migraciones habilitan RLS en todas las tablas, separan permisos por rol y dueno, y conservan los diez inventarios cerrados mas recientes por area.

## Despliegue en Vercel

1. Importa este repositorio en Vercel.
2. Configura las tres variables de entorno del proyecto.
3. Selecciona Node.js compatible y despliega.
4. En Supabase, agrega el dominio de Vercel a los redirect URLs.

## Conexion manual entre GitHub, Supabase y Vercel

No publiques secretos ni crees archivos `.env.local` dentro del repositorio.

1. En Supabase, abre el proyecto y ejecuta las migraciones de `supabase/migrations` en el SQL Editor, en orden por fecha.
2. En Supabase, crea el usuario administrador en Authentication y asigna su UUID al rol `admin` en `profiles`.
3. En Vercel, importa `Felipe-Marulanda/Inventarios-ETIOPIA` desde GitHub.
4. En Vercel, configura `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y `SUPABASE_SERVICE_ROLE_KEY` como variables de entorno.
5. En Supabase, agrega el dominio generado por Vercel a Site URL y Redirect URLs.
6. Desplegar desde Vercel activara un nuevo despliegue cada vez que se haga push a `main`.
