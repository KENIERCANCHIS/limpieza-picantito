# Stock de Picantito 2

Cocina comparte en WhatsApp el enlace `?stock=cocina#productos`. El grupo puede seguir recibiendo la foto. La persona que carga el stock abre el enlace, inicia sesión, confirma la fecha de servicio y adjunta esa misma foto. Puede mantener su sesión en su equipo para las próximas cargas.

- **Cocina** carga una foto para hoy o mañana. El formulario propone mañana. Si el lector reconoce un kardex P2 con saldos legibles, la carga publica el stock automáticamente; las filas con dudas aparecen como Sin confirmar.
- **Encargado** abre `?stock=encargado#productos`, selecciona la fecha, compara la foto con el borrador y publica. Si falla la lectura, puede transcribir la foto en el editor. El encargado puede corregir la lista publicada desde la misma foto mientras exista su borrador. Una nueva foto también permite actualizar el stock.
- **Mesero** abre `#productos` y ve el stock confirmado del día de Lima sin iniciar sesión. Cocina y el encargado usan cuentas asignadas a sus roles.

Las fotos se guardan en un depósito privado. Una foto nueva reemplaza el borrador pendiente de su fecha. Si la foto no se pudo leer o el lector no confirma P2, se conserva el último stock publicado para esa fecha y el encargado puede completar el borrador. La pestaña de consulta incluye una actualización manual y muestra la hora de publicación.

En el requerimiento de Picantito 2, el encabezado P2 identifica el local. **Obser.** indica el saldo de cierre y una raya horizontal indica agotado. En Langostinos, si hay un aspa y una cantidad legible en Inicio, el borrador conserva esa cantidad y pide confirmarla. Las celdas vacías y los tachones quedan pendientes. El sistema también lee productos añadidos al pie y normaliza unidades como Blss y porc.

## Activación

1. Crear o seleccionar un proyecto de Supabase. Ejecutar las migraciones SQL y desplegar la función `stock` con `verify_jwt = false` según `supabase/config.toml`. La función valida cada sesión con Supabase Auth y comprueba el rol antes de leer o modificar datos.
2. Configurar `OPENAI_API_KEY` como secreto de Edge Functions. `STOCK_VISION_MODEL` es opcional. La función usa las credenciales del proyecto que inyecta Supabase. En proyectos con las claves heredadas deshabilitadas, configurar también `STOCK_AUTH_KEY` con la clave publicable y `STOCK_DB_KEY` con la clave de servidor. Si la aplicación se sirve desde otro origen, configurar `STOCK_WEB_ORIGIN`.
3. Habilitar correo y contraseña en Supabase Auth, deshabilitar el registro abierto y crear las cuentas del equipo. Asociar el UUID de cada cuenta en el editor SQL:

   ```sql
   insert into public.stock_staff (user_id, role)
   values ('UUID_DE_LA_CUENTA', 'cocina');
   ```

   Los otros roles admitidos son `encargado` y `mesero`. Repetir para cada cuenta según corresponda.
4. Completar `stock-config.js` con la URL del proyecto y su clave publicable. Guardar las demás credenciales únicamente en Supabase.
5. Probar la carga con una foto real desde el celular, comprobar la publicación automática, probar una corrección con una cuenta de encargado y verificar la lista en una ventana sin sesión. Confirmar también que un mesero no pueda leer una foto ni publicar un borrador.

Las fotos de borradores anteriores permanecen privadas en `stock-fotos`. Hasta definir una política de retención, se pueden eliminar manualmente las que ya no corresponden a un `draft_id` activo.
