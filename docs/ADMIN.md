# Alta y baja de administradores · Taximun

> Este documento existe porque la mejora §3 detectó que **backend y base de datos
> decidían «quién es admin» con criterios distintos**. Desde el commit de esta
> mejora el backend acepta **cualquiera de las dos** fuentes, pero el alta
> correcta sigue haciéndose en **las dos** para que el admin tenga acceso
> completo (UI + RPC con `security definer`).

## Las dos capas

| Capa | Qué se evalúa | Dónde se configura |
|---|---|---|
| Backend (`adminProcedure`) | `email ∈ ADMIN_EMAILS` **o** `app_metadata.role === 'admin'` | Vercel → Environment Variables → `ADMIN_EMAILS` |
| Base de datos (`taximun_is_admin()`) | `auth.jwt() → 'app_metadata' ->> 'role' = 'admin'` | Supabase → Authentication → Users → editar usuario → *App metadata* |

Desde la mejora, si **solo** está en una de las dos capas:

- el backend **avisa en los logs** (`[Auth] Admin incoherente para …`) y
- el admin funcionará a medias: por ejemplo, verá el panel pero las RPC que
  usan `taximun_is_admin()` le devolverán datos de usuario normal, o al revés.

## Alta de un admin nuevo (en este orden)

1. **Base de datos** — Supabase Studio → Authentication → Users → selecciona el
   usuario → *Edit user* → **App metadata**:

   ```json
   { "role": "admin" }
   ```

   (No lo pongas en *User metadata*: ese campo lo puede escribir el propio
   usuario y no lo evalúa la RLS.)

2. **Backend** — añade su email a `ADMIN_EMAILS` en Vercel (lista separada por
   comas) y redeploy. Sin esto, si el email no está, el usuario **sigue siendo
   admin** gracias al paso 1; se añade para que todo quede coherente y sin avisos.

3. **Comprobación** (con el JWT del usuario):

   ```bash
   # Debe devolver true
   curl -s "$SUPABASE_URL/rest/v1/rpc/taximun_is_admin" \
     -H "apikey: $ANON_KEY" -H "Authorization: Bearer $USER_JWT" \
     -H "Content-Type: application/json" -d '{}'
   ```

   Y en la app, que aparezca el menú de administración.

## Baja de un admin

1. Quita su email de `ADMIN_EMAILS` (Vercel) **y**
2. borra `app_metadata.role` (Supabase) — o ponle `"passenger"`.

Nunca solo una de las dos: el aviso del log te lo recordará.

## Admins actuales

| Email | `app_metadata.role` |
|---|---|
| `fuadel21@hotmail.com` | `admin` |

> Última revisión: ver el commit que acompaña a esta mejora.
