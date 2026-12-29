# Inventarios Etiopia

Aplicacion movil para inventarios diarios de cocina, bar y meseros. Construida con Next.js App Router, TypeScript, Tailwind, Supabase y Vercel.

El inventario de cocina recorre Porcionado, Preparados, Fruver, Paquetes y Aseo y empaque, en ese orden. Dentro de cada grupo, respeta el orden de los productos.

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
- `SUPABASE_SECRET_KEY`: clave secreta, solo en servidor. Nunca la prefije con `NEXT_PUBLIC_`.
- `RESEND_API_KEY`: clave API de Resend, solo en servidor.
- `RESEND_FROM_EMAIL`: remitente verificado en Resend, por ejemplo `Inventarios Etiopia <inventarios@tu-dominio.com>`.

Configura `RESEND_API_KEY` y `RESEND_FROM_EMAIL` en Vercel Production y Preview. En desarrollo, agrégalas a `.env.local`.

Los archivos `.env*` estan excluidos de Git. No copie contrasenas ni claves en codigo o migraciones.

## Configuracion de Supabase

1. Crea un proyecto.
2. En Authentication > Providers desactiva registro publico.
3. Aplica todas las migraciones de `supabase/migrations` en orden por fecha. La migracion `secure_admin_aal2_and_area_rls` aplica los permisos AAL2 y el aislamiento por area; debe estar aplicada antes de usar la nueva version.
4. Crea el primer usuario desde Authentication > Users.
5. Agrega su perfil en `public.profiles` con el rol `admin` y `active = true`. Usa el mismo UUID del usuario.
6. En Authentication > MFA habilita TOTP.
7. En el primer ingreso, el administrador escanea el codigo QR con una aplicacion autenticadora y confirma un codigo de seis digitos. En ingresos posteriores confirma un codigo vigente antes de acceder a funciones administrativas.
8. Configura la URL del sitio y los redirect URLs permitidos.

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
npx supabase test db
```

`npx supabase test db` ejecuta las pruebas RLS contra la base local; inicia primero el stack con `npx supabase start`. Las migraciones habilitan RLS en todas las tablas, separan permisos por rol y area, exigen AAL2 para privilegios administrativos y conservan los diez inventarios cerrados mas recientes por area.

## Desbloqueo manual si falla el correo

En Supabase SQL Editor, ejecuta:

```sql
update public.admin_verification_state
set
  failed_attempts = 0,
  locked_at = null,
  unlock_code_hash = null,
  unlock_code_attempts = 0,
  unlock_code_expires_at = null,
  resend_count = 0,
  resend_window_started_at = null,
  updated_at = now()
where user_id = (
  select id
  from auth.users
  where email = 'juan.castro.felipe.2004@gmail.com'
);
```

Luego vuelve a iniciar sesión y confirma el código de autenticación.

## Despliegue en Vercel

1. Importa este repositorio en Vercel.
2. Configura las cinco variables de entorno del proyecto.
3. Selecciona Node.js compatible y despliega.
4. En Supabase, agrega el dominio de Vercel a los redirect URLs.

## Conexion manual entre GitHub, Supabase y Vercel

No publiques secretos ni crees archivos `.env.local` dentro del repositorio.

1. En Supabase, abre el proyecto y ejecuta las migraciones de `supabase/migrations` en el SQL Editor, en orden por fecha.
2. En Supabase, crea el usuario administrador en Authentication y asigna su UUID al rol `admin` en `profiles`.
3. En Vercel, importa `Felipe-Marulanda/Inventarios-ETIOPIA` desde GitHub.
4. En Vercel, configura `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `RESEND_API_KEY` y `RESEND_FROM_EMAIL` como variables de entorno.
5. En Supabase, agrega el dominio generado por Vercel a Site URL y Redirect URLs.
6. Desplegar desde Vercel activara un nuevo despliegue cada vez que se haga push a `main`.
