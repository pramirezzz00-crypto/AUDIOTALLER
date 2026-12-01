// Historial de versiones: qué cambió y qué se corrigió en cada una (Configuración › Actualizaciones y ayuda).
const VERSION_HISTORY = [
    {version: '0.4.1', fecha: '1 de diciembre de 2026', cambios: [
        'Un solo enlace para el artista: las invitaciones llevan la portada del portal, donde ve sus playlists y presupuestos juntos, y desde cada uno vuelve con «← Mi portal».',
        'La portada del portal muestra solo el ingreso, con «¿Olvidaste tu contraseña?» para recuperarla por correo.',
        '«Contraseña nueva» en Portal del artista para crearle otra a cualquier persona.',
        'Las respuestas de los presupuestos y las devoluciones llegan solas cada 5 minutos, y en Inicio está «Revisar respuestas del portal» para traerlas en el momento.',
        'Inicio muestra los presupuestos en el portal con lo que respondió cada uno y quién falta.',
        'Un presupuesto aceptado queda cerrado en el portal; si lo borrás, se retira y le desaparece al artista.',
        'En las bandas, cada devolución en el portal muestra quién la dejó.',
        'Manual actualizado, con cómo recuperar o cambiar la contraseña de un artista.',
    ], correcciones: [
        'El estado del presupuesto no cambiaba cuando el artista aceptaba, rechazaba o pedía un ajuste.',
        'Al abrir un presupuesto o una playlist desde Mi portal aparecía un segundo la pantalla de ingreso.',
        'La portada del portal repetía la información en dos secciones.',
    ]},
    {version: '0.4.0', fecha: '1 de diciembre de 2026', cambios: [
        'Portal del artista con dos caras: el artista entra a la portada con su usuario y ve juntos sus playlists y sus presupuestos; el productor ve en AudioTaller, por persona, el usuario, la contraseña, lo que tiene compartido y un registro de todo lo enviado, respondido y retirado.',
        'Presupuestos: «Enlace y accesos» con WhatsApp, correo y Gmail para cada destinatario (el mensaje se abre listo, sin enviarse solo); los presupuestos que esperan respuesta aparecen en Inicio.',
        'Deshacer con Ctrl+Z en todas las secciones: todo lo que se borra o se quita se puede recuperar. Los presupuestos borrados van a la Papelera.',
        'Micrófonos: «Lo tengo en mi estudio» (subir una ficha ya no lo marca como tuyo), foto del micrófono (también tomada de la ficha), varias curvas con nombre (frente y atrás, con filtro, efecto de proximidad), ver solo la imagen, solo la curva o ambas, lupa sobre la imagen, arrastrar fichas y traer la curva de la página del fabricante.',
        'Plan de grabación: botón «Ordenar cables», auriculares cableados por el borde de la sala con su bus (Bus 1-2, Bus 3-4) y referencias de cada tipo de cable.',
        'Plugins: guías de reverb (Room, Hall, Plate, Spring, Chamber, Ambience, Convolution, Shimmer), de delay con calculadora por BPM y tap tempo, y de los efectos de modulación.',
        'Mediateca: aviso en rojo cuando un archivo perdió su ubicación y botón para limpiarlo de la vista.',
        'Alta del artista: primero País de residencia, después Provincia y Localidad.',
        'Comandos de teclado nuevos (Alt+I Inicio, Alt+P Producciones, Alt+M Mediateca, Alt+A Artistas, Alt+L Lanzamientos, Alt+E Entidades, Ctrl+Shift+P Playlist, Ctrl+Shift+C Nueva playlist).',
        'Historial de versiones en Configuración.',
    ], correcciones: [
        'Escribir el arroba con Alt+64 llevaba a otra sección: los atajos con Alt ya no actúan mientras escribís.',
        'Borrar una playlist en borrador daba «FOREIGN KEY constraint failed».',
        'Presupuestos: los artistas nuevos no aparecían; sin cotización daba «fuera de rango»; los ítems y bloques agregados no se veían hasta cambiar de hoja; dos presupuestos podían tener el mismo número; al enviarlo por el portal no se veían el enlace ni los accesos.',
        'La Mediateca mostraba «take» y «mix» en inglés: ahora dice Grabación y Mezcla.',
        'Con dos o más curvas en el mismo gráfico se dibujaba una curva equivocada: ahora se conserva la imagen real.',
        'Después de actualizar, la ventana podía usar partes viejas guardadas en caché.',
    ]},
    {version: '0.3.9', fecha: '30 de noviembre de 2026', cambios: [
        'Mediateca (antes Catálogo) con videos, PDF, sesiones de DAW y de edición.',
        'Presupuestos por el portal con respuesta de cada integrante, seguimiento de pagos e informe en PDF, bloques predefinidos y alcance audiovisual.',
        'Audiovisual con miniatura, guion y decupage por escenas y proyecto para Premiere y DaVinci.',
        'Alta de artista por tipo, integrantes con historial e instrumentos; formularios por integrante.',
        'Diálogos propios, menú contextual, ortografía, vista en grilla o lista, deshacer y comandos de teclado.',
    ], correcciones: ['Error en Devoluciones, plantillas nativas de los DAW, FL Studio en el plan de grabación y totales del presupuesto al 100 %.']},
    {version: '0.3.8', fecha: '30 de noviembre de 2026', cambios: ['Indicador del portal en Inicio con «Reconectar Google», instructivo con capturas y prompts de IA asistida y automática.'], correcciones: []},
    {version: '0.3.7', fecha: '30 de noviembre de 2026', cambios: ['Portal del artista siempre accesible, estado y actualización sin publicar, portada pública y política de privacidad con los datos del productor.'], correcciones: []},
    {version: '0.3.6', fecha: '29 de noviembre de 2026', cambios: ['Página de privacidad del portal.'], correcciones: ['Instructivo para publicar la app de Google.']},
    {version: '0.3.5', fecha: '28 de noviembre de 2026', cambios: ['Instaladores completos para Windows y Mac.'], correcciones: []},
    {version: '0.3.4', fecha: '28 de noviembre de 2026', cambios: ['Manual de uso dentro de la app e instalador de Windows.'], correcciones: []},
    {version: '0.3.2', fecha: '28 de noviembre de 2026', cambios: ['Unidades según el Sistema Internacional.'], correcciones: []},
    {version: '0.3.1', fecha: '28 de noviembre de 2026', cambios: ['DI estéreo, músicos de cuerdas y vientos, curvas de micrófonos leídas de imágenes y PDF.'], correcciones: []},
    {version: '0.3.0', fecha: '23 de noviembre de 2026', cambios: ['Rediseño «Sala de control» e instalador de Windows.'], correcciones: []},
];
function versionHistoryHtml() {
    return `<details class="upd-history"><summary>Historial de versiones</summary>${VERSION_HISTORY.map(v => `<article><h3>${esc(v.version)} <small class="muted">${esc(v.fecha)}</small></h3>
        ${v.cambios.length ? `<p class="eyebrow">Novedades</p><ul>${v.cambios.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
        ${v.correcciones.length ? `<p class="eyebrow">Correcciones</p><ul>${v.correcciones.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}</article>`).join('')}</details>`;
}
