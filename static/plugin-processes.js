// Plugins › Por proceso: buscador por tipo de procesamiento (qué hace, cuándo usarlo y qué tenés instalado para hacerlo),
// con los plugins nativos de cada DAW. Se clasifica por el nombre del plugin: es orientativo, no lee el plugin.
const PROC_GROUPS = [
    {key: 'espectrales', nombre: 'Espectrales', bajada: 'Ecualización y filtros: cambian el balance de frecuencias.'},
    {key: 'dinamicos', nombre: 'Dinámicos', bajada: 'Controlan la diferencia entre lo fuerte y lo suave.'},
    {key: 'tiempo', nombre: 'De tiempo', bajada: 'Agregan espacio y repeticiones.'},
    {key: 'modulacion', nombre: 'Modulación', bajada: 'Mueven en el tiempo el tono, la fase, el volumen o el filtro.'},
];
const PROCESSES = [
    {key: 'fpa', grupo: 'espectrales', nombre: 'Filtro pasa altos (FHP · HPF)', alias: 'low cut corte de graves',
     que: 'Deja pasar los agudos y corta los graves por debajo de la frecuencia elegida. La pendiente (6 dB/oct, 12 dB/oct, 24 dB/oct o 48 dB/oct) define qué tan abrupto es el corte.',
     cuando: 'Limpiar retumbe, ruido de manipulación y graves que no aportan (voces, guitarras, overheads, platillos) para dejarles lugar al bombo y al bajo. Ojo con cortar de más: se pierde cuerpo.'},
    {key: 'fpb', grupo: 'espectrales', nombre: 'Filtro pasa bajos (FLP · LPF)', alias: 'high cut corte de agudos',
     que: 'Deja pasar los graves y corta los agudos por encima de la frecuencia elegida.',
     cuando: 'Sacar siseo o chirrido, oscurecer y alejar un sonido (mandarlo atrás en la mezcla), domar sintes o guitarras con distorsión, y efectos de filtro que se abren.'},
    {key: 'shelving', grupo: 'espectrales', nombre: 'Shelving (estantería)', alias: 'pultec baxandall brillo aire cuerpo',
     que: 'Sube o baja parejo todo lo que está por encima (high shelf) o por debajo (low shelf) de una frecuencia.',
     cuando: 'Cambios de color amplios y musicales: aire en voces y master (de 10 kHz a 16 kHz), cuerpo en graves. Los EQ pasivos tipo Pultec permiten el truco de subir y bajar en la misma zona.'},
    {key: 'parametrico', grupo: 'espectrales', nombre: 'Paramétrico', alias: 'campana bell notch q',
     que: 'Bandas con frecuencia, ganancia y ancho (Q) independientes. Con Q angosto hace cortes quirúrgicos (notch).',
     cuando: 'Corregir resonancias, sacar «caja» o nasalidad, esculpir espacio entre instrumentos que se pisan. Primero cortá con Q angosto buscando el problema; para realzar, mejor Q ancho.'},
    {key: 'eqdinamico', grupo: 'espectrales', nombre: 'EQ dinámico y supresor de resonancias', alias: 'dynamic eq soothe',
     que: 'Una banda de EQ que actúa solo cuando esa zona supera un umbral, como un compresor por frecuencia.',
     cuando: 'Resonancias que aparecen solo en algunas notas, sibilancias, una guitarra que se pone áspera solo en los fuertes. Mejor que un EQ fijo cuando el problema va y viene.'},
    {key: 'tilt', grupo: 'espectrales', nombre: 'Tilt (inclinación)', alias: 'balance tonal',
     que: 'Inclina todo el espectro alrededor de un punto central: más agudos y menos graves, o al revés, con un solo control.',
     cuando: 'Correcciones tonales globales rápidas en buses y master, o para acercar el balance a una referencia sin tocar banda por banda.'},

    {key: 'compresion', grupo: 'dinamicos', nombre: 'Compresión descendente', alias: 'compresor comp sibilancia eses techo picos pegamento',
     que: 'Baja el volumen de lo que supera el umbral según el ratio. Ataque y release definen qué parte del sonido toca.',
     cuando: 'Emparejar una voz o un bajo, dar punch a la batería, «pegar» un bus. Ataque lento deja pasar el golpe (más punch); ataque rápido lo controla (más parejo).',
     subtipos: [
        {key: 'optico', nombre: 'Óptico', que: 'Respuesta lenta y suave que depende del programa (LA-2A, CL 1B).', cuando: 'Voces, bajo, cuerdas: emparejar sin que se note.'},
        {key: 'vca', nombre: 'VCA', que: 'Preciso, rápido y limpio (SSL Bus, dbx 160, API 2500).', cuando: 'Bus de batería y de mezcla, bombo y redoblante con punch.'},
        {key: 'fet', nombre: 'FET', que: 'Muy rápido y con color agresivo (1176).', cuando: 'Voces de rock, rooms de batería aplastados, bajo con mordida, compresión en paralelo.'},
        {key: 'varimu', nombre: 'Válvula · Vari-Mu', que: 'Suave, redondo, compresión que crece de a poco (Fairchild, Manley).', cuando: 'Bus de mezcla y master: pegamento y calidez.'},
        {key: 'digital', nombre: 'Digital transparente', que: 'Sin color propio, con todos los controles (Pro-C, ReaComp).', cuando: 'Cuando querés controlar sin cambiar el timbre; lookahead para picos.'},
        {key: 'multibanda', nombre: 'Multibanda', que: 'Comprime cada zona de frecuencias por separado.', cuando: 'Master y buses: controlar graves que bombean sin tocar la voz.'},
        {key: 'limitador', nombre: 'Limitador', que: 'Ratio altísimo y ataque instantáneo: ningún pico pasa el techo.', cuando: 'Último plugin del master (techo de pico verdadero, por ejemplo −1 dBTP) y para controlar picos sueltos.'},
        {key: 'deesser', nombre: 'De-esser', que: 'Comprime solo la zona de las eses y la sibilancia (de 5 kHz a 9 kHz).', cuando: 'Voces con sibilancia, platillos que lastiman.'},
     ]},
    {key: 'ascendente', grupo: 'dinamicos', nombre: 'Compresión ascendente', alias: 'upward ott',
     que: 'Sube lo que está por debajo del umbral en vez de bajar lo fuerte: aparecen los detalles y las colas.',
     cuando: 'Densidad y detalle (respiraciones, colas de reverb, room). El OTT es el clásico de la electrónica. Usalo con mezcla en paralelo: se pone ruidoso rápido.'},
    {key: 'exp_desc', grupo: 'dinamicos', nombre: 'Expansión descendente · puerta', alias: 'gate noise gate expansor',
     que: 'Baja lo que queda por debajo del umbral. La puerta (gate) lo corta del todo; el expansor lo atenúa de a poco.',
     cuando: 'Bleed entre toms, ruido de amplificador entre frases, colas de room que ensucian. El expansor suena más natural que la puerta.'},
    {key: 'exp_asc', grupo: 'dinamicos', nombre: 'Expansión ascendente · transientes', alias: 'transient shaper designer ataque sustain',
     que: 'Realza los picos (o el ataque) por encima de lo que había. Los modeladores de transientes separan ataque y sustain.',
     cuando: 'Devolver vida a una batería sobrecomprimida, más clic al bombo, más golpe a la guitarra acústica; o sacar room bajando el sustain.'},

    {key: 'reverb', grupo: 'tiempo', nombre: 'Reverb', alias: 'reverberación sala room plate placa hall cámara chamber resorte spring convolución ambience shimmer',
     que: 'Simula un espacio. En la industria los tipos se nombran en inglés: Room, Hall, Plate, Spring, Chamber, Ambience y Convolution (respuestas al impulso de lugares reales).',
     cuando: 'Ubicar los instrumentos en un mismo lugar y en profundidad. Pre-delay para que la voz no se aleje, EQ en la reverb (cortá graves y algo de agudos) para que no embarre. Mejor en envío (bus) que en inserción.',
     ajustes: 'Decay (tiempo de caída): Room de 0,3 s a 1,2 s · Plate de 1 s a 2,5 s · Hall de 1,8 s a 4 s. Pre-delay de 10 ms a 40 ms (o a tempo: una fusa o una semifusa). Mezcla en envío al 100 % húmedo.',
     subtipos: [
        {key: 'room', nombre: 'Room', que: 'Una habitación chica o mediana: reflexiones tempranas marcadas y cola corta (de 0,3 s a 1,2 s).', cuando: 'Batería, guitarras y voces que tienen que sonar «en un lugar» sin alejarse. Pegar instrumentos grabados en lugares distintos.'},
        {key: 'hall', nombre: 'Hall', que: 'Una sala de conciertos: cola larga y envolvente (de 1,8 s a 4 s), sin reflexiones tempranas fuertes.', cuando: 'Cuerdas, orquestaciones, pianos, baladas y voces que piden grandeza. Con pre-delay para no perder la claridad.'},
        {key: 'plate', nombre: 'Plate', que: 'Una placa de metal vibrando (EMT 140): densa, brillante y sin sensación de espacio físico.', cuando: 'La clásica para voces y redoblante: brilla, se despega de la mezcla y no ensucia los graves.'},
        {key: 'spring', nombre: 'Spring', que: 'Resortes dentro de un amplificador: rebota, «boing» metálico y cola irregular.', cuando: 'Guitarras surf, rockabilly y reggae/dub, órganos, efectos lo-fi. Tiene carácter: se nota.'},
        {key: 'chamber', nombre: 'Chamber', que: 'Una cámara de eco (sala revestida con un parlante y micrófonos, como las de Abbey Road): cálida y densa, entre Room y Hall.', cuando: 'Voces y mezclas con sabor clásico de los 60 y 70; da profundidad sin el brillo de la placa.'},
        {key: 'ambience', nombre: 'Ambience', que: 'Solo las primeras reflexiones, casi sin cola: da aire sin sonar a reverb.', cuando: 'Para que algo grabado seco suene natural y cerca, en diálogos, voces al frente y baterías programadas.'},
        {key: 'convolucion', nombre: 'Convolution', que: 'Usa la respuesta al impulso (IR) grabada de un lugar o de un equipo real: el espacio suena idéntico al original.', cuando: 'Realismo (iglesias, estudios, salas famosas) y para recrear equipos clásicos (placas, cámaras). Gasta más CPU y se ajusta menos que una algorítmica.'},
        {key: 'shimmer', nombre: 'Shimmer', que: 'Una reverb larga con cambio de afinación (octava arriba) realimentado: cola etérea que sube.', cuando: 'Pads, guitarras ambient, transiciones y finales. Con poca mezcla.'},
     ]},
    {key: 'delay', grupo: 'tiempo', nombre: 'Delay', alias: 'eco echo slap ping pong tape cinta bpm tempo negra corchea',
     que: 'Repite la señal con un tiempo y una realimentación (feedback). Según la máquina, las repeticiones salen limpias, más oscuras (analógico) o con el carácter de la cinta.',
     cuando: 'Slap corto (de 80 ms a 140 ms) para engordar una voz, delays a tempo (negra, corchea con puntillo) para dar espacio sin reverb, ping-pong para abrir el estéreo.',
     ajustes: 'Feedback de 15 % a 35 % para que se escuche sin amontonarse. Filtrá las repeticiones (pasa altos en 200 Hz, pasa bajos en 5 kHz) para que no compitan con la voz. Calculá el tiempo con la calculadora de abajo.',
     subtipos: [
        {key: 'slap', nombre: 'Slapback', que: 'Una sola repetición corta (de 80 ms a 140 ms), sin realimentación.', cuando: 'Voces de rockabilly y country, guitarras, engordar sin reverb.'},
        {key: 'digital', nombre: 'Digital', que: 'Repeticiones idénticas y limpias, con tiempos exactos.', cuando: 'Delays rítmicos a tempo, efectos precisos, cuando no querés que el eco cambie el timbre.'},
        {key: 'tape', nombre: 'Tape (cinta)', que: 'Simula un eco de cinta (Space Echo, Echoplex): cada repetición se oscurece, se satura y fluctúa (wow y flutter).', cuando: 'Voces y guitarras con calidez, dub, psicodelia; subiendo el feedback se autooscila.'},
        {key: 'analogico', nombre: 'Analógico (BBD)', que: 'Chips de los pedales clásicos (Memory Man, DM-2): repeticiones más oscuras y suaves que se pierden.', cuando: 'Guitarras y sintes: el eco acompaña sin competir con la fuente.'},
        {key: 'pingpong', nombre: 'Ping-pong', que: 'Las repeticiones alternan entre izquierda y derecha.', cuando: 'Abrir el estéreo de una voz o un sinte que está al centro.'},
        {key: 'multitap', nombre: 'Multi-tap', que: 'Varias repeticiones con tiempos, paneos y niveles distintos al mismo tiempo.', cuando: 'Patrones rítmicos complejos y texturas: armar un groove con los ecos.'},
        {key: 'doubler', nombre: 'Doubler (ADT)', que: 'Un retraso muy corto (de 10 ms a 30 ms) con leve modulación: simula una segunda toma.', cuando: 'Duplicar voces o guitarras cuando no hay doble toma.'},
     ]},

    {key: 'chorus', grupo: 'modulacion', nombre: 'Chorus', alias: 'coro ensemble dimension',
     que: 'Copias levemente retrasadas (de 15 ms a 35 ms) cuyo retraso sube y baja con un LFO: la afinación oscila apenas y suena a varios tocando a la vez.',
     cuando: 'Ensanchar guitarras limpias, pads y coros; con poca mezcla en voces para engrosar. En el bajo, solo en los agudos para no perder el centro.',
     ajustes: 'Rate de 0,3 Hz a 1,5 Hz, depth bajo o medio, mezcla de 20 % a 50 %. Más rate y depth: más desafinado y «líquido».',
     subtipos: [
        {key: 'analogico', nombre: 'Analógico (BBD)', que: 'Chorus de pedal o de sinte (CE-1, CE-2, Juno-60): cálido y con algo de ruido.', cuando: 'Guitarras limpias de los 80, pads y Rhodes.'},
        {key: 'dimension', nombre: 'Dimension · Ensemble', que: 'Varias voces sutiles con modulación casi imperceptible (Roland Dimension D, ensembles de cuerdas).', cuando: 'Ensanchar sin que se note el efecto: voces, pianos, buses.'},
        {key: 'tri', nombre: 'Tri-chorus', que: 'Tres líneas de modulación desfasadas, una a cada lado y otra al centro.', cuando: 'Estéreo muy ancho en guitarras y teclados.'},
     ]},
    {key: 'phaser', grupo: 'modulacion', nombre: 'Phaser', alias: 'fase etapas',
     que: 'Mezcla la señal con una copia que pasó por filtros pasa todo: aparecen muescas que un LFO barre por el espectro, el clásico «remolino».',
     cuando: 'Guitarras, Rhodes, sintes y efectos de transición. Lento en pads; rápido para un efecto evidente.',
     ajustes: 'Rate de 0,1 Hz a 1 Hz (o a tempo), feedback (resonance) bajo para algo sutil y alto para silbido marcado. Más etapas: muescas más profundas.',
     subtipos: [
        {key: 'cuatro', nombre: '4 etapas', que: 'Dos muescas, suave y musical (Phase 90, Small Stone).', cuando: 'Guitarras rítmicas y Rhodes.'},
        {key: 'ocho', nombre: '8 a 12 etapas', que: 'Más muescas, efecto más profundo y sintético.', cuando: 'Sintes y efectos marcados.'},
        {key: 'univibe', nombre: 'Uni-Vibe', que: 'Fases desiguales con bombitas: entre phaser y chorus, ondulante.', cuando: 'Guitarras psicodélicas (Hendrix), órganos.'},
     ]},
    {key: 'flanger', grupo: 'modulacion', nombre: 'Flanger', alias: 'jet',
     que: 'Un delay muy corto (de 1 ms a 10 ms) modulado y con realimentación: las muescas del filtro peine se mueven, el efecto «avión».',
     cuando: 'Efectos marcados en guitarras, baterías, voces en puentes o transiciones.',
     ajustes: 'Rate lento (de 0,1 Hz a 0,5 Hz) para el barrido clásico; feedback positivo: metálico, negativo: más hueco. Mezcla al 50 %.',
     subtipos: [
        {key: 'cinta', nombre: 'Tape · thru-zero', que: 'El original: dos cintas, una se frena con el dedo; el retraso pasa por cero y la señal se cancela un instante.', cuando: 'Baterías y mezclas enteras con el «jet» de los 60 y 70.'},
        {key: 'bbd', nombre: 'Jet (BBD)', que: 'Flanger de pedal con mucha realimentación: metálico e intenso.', cuando: 'Guitarras de rock y efectos.'},
     ]},
    {key: 'tremolo', grupo: 'modulacion', nombre: 'Trémolo', alias: 'autopan paneo',
     que: 'Modula el volumen en ciclos (o el paneo, en el autopan).',
     cuando: 'Guitarras y teclados con pulso, sincronizado al tempo.',
     ajustes: 'Rate a tempo (negra, corchea o tresillo de corchea), depth de 30 % a 80 %; onda senoidal suave, cuadrada para cortes tipo «gate».',
     subtipos: [
        {key: 'amplitud', nombre: 'Amplitud (bias · óptico)', que: 'Sube y baja el volumen, como en los amplificadores Fender.', cuando: 'Guitarras surf, country y western.'},
        {key: 'harmonico', nombre: 'Armónico', que: 'Alterna graves y agudos en vez del volumen (amplificadores Brownface).', cuando: 'Movimiento más sutil y con textura.'},
        {key: 'autopan', nombre: 'Autopan', que: 'Mueve el sonido de izquierda a derecha.', cuando: 'Teclados, hi-hats, efectos en estéreo.'},
     ]},
    {key: 'vibrato', grupo: 'modulacion', nombre: 'Vibrato · rotary', alias: 'leslie rotor',
     que: 'Modula la afinación en ciclos (sin la señal original, a diferencia del chorus). El rotary simula el parlante giratorio Leslie.',
     cuando: 'Órganos, guitarras y voces con movimiento sutil.',
     ajustes: 'Rate de 4 Hz a 7 Hz como un vibrato natural; depth bajo. En el rotary, «chorale» lento y «tremolo» rápido, con la aceleración del rotor.',
     subtipos: [
        {key: 'vibrato', nombre: 'Vibrato', que: 'Solo la señal modulada en afinación.', cuando: 'Guitarras y voces con ondulación.'},
        {key: 'rotary', nombre: 'Rotary (Leslie)', que: 'Bocina y rotor girando: modulación de afinación, volumen y espacio a la vez.', cuando: 'Órgano Hammond, guitarras y Rhodes.'},
     ]},
    {key: 'wah', grupo: 'modulacion', nombre: 'Wah · autofiltro', alias: 'auto wah envelope filter',
     que: 'Un filtro resonante que se mueve con un pedal, un LFO o la dinámica de lo que suena.',
     cuando: 'Guitarras funk, bajos con envelope filter, sintes y transiciones que se abren.',
     ajustes: 'Resonancia (Q) alta para el «cuac»; en el envelope, la sensibilidad decide cuánto se abre con cada golpe.',
     subtipos: [
        {key: 'pedal', nombre: 'Pedal', que: 'Lo maneja el músico con el pie (Cry Baby).', cuando: 'Solos y rítmicas funk.'},
        {key: 'auto', nombre: 'Auto-wah (LFO)', que: 'Se abre y cierra solo, a tempo.', cuando: 'Patrones repetitivos, sintes.'},
        {key: 'envelope', nombre: 'Envelope filter', que: 'Se abre según la fuerza con que se toca (Mu-Tron).', cuando: 'Bajo y clavinet funk.'},
     ]},
];

// Nombres conocidos (y palabras clave) → proceso y subtipo. De lo más específico a lo más general.
const PROC_RULES = [
    [/la-?2a|cla-?2a|\bopto|cl ?1b|tube-?tech|ll?a-?3a/i, 'compresion', 'optico'],
    [/1176|cla-?76|\bfet\b|bf-?76|purple ?audio|distressor/i, 'compresion', 'fet'],
    [/fairchild|vari-?mu|manley|\b6[67]0\b|puigchild|mu ?tube|\bmu\b/i, 'compresion', 'varimu'],
    [/ssl.*(bus|comp|g ?master)|glue|dbx ?160|api ?2500|\bvca\b|bus ?comp|kramer ?pie|ssl ?comp/i, 'compresion', 'vca'],
    [/pro-?mb|multi-?band|\bc[46]\b|maximus|multipressor|xcomp|mb ?comp|dynamics ?multi|soundgoodizer/i, 'compresion', 'multibanda'],
    [/pro-?l\b|pro-?l ?2|limit|\bl[123]\b|maximi[sz]er|elevate|brickwall/i, 'compresion', 'limitador'],
    [/de-?ess|pro-?ds|sibil|dess/i, 'compresion', 'deesser'],
    [/\bott\b|upward|ascend/i, 'ascendente'],
    [/pro-?c\b|pro-?c ?2|compress|\bcomp\b|dyn ?3|reacomp|squash|kotelnikov|\bdc1a/i, 'compresion', 'digital'],
    [/gate|pro-?g\b|expand|drumgate|reagate/i, 'exp_desc'],
    [/transient|smack|\btsd\b|envelope ?shaper|enveloper|trans-?x|punch|drum ?buss|\bspl\b/i, 'exp_asc'],
    [/pultec|\beqp|\bmeq|baxandall|shelf|passive ?eq|massive ?passive|vintage ?(tube|graphic|console) ?eq/i, 'shelving'],
    [/tilt/i, 'tilt'],
    [/dynamic ?eq|\bf6\b|soothe|smooth ?operator|tdr ?nova|resonan|pro-?q ?[34]/i, 'eqdinamico'],
    [/hpf|high ?pass|low ?cut|(?<!fab)filter|philter|volcano|morph ?filter/i, 'fpa'],
    [/lpf|low ?pass|high ?cut|(?<!fab)filter|philter|volcano|morph ?filter/i, 'fpb'],
    [/pro-?q|\beq\b|eq ?(8|eight|three|iii)|equali|channel ?(eq|strip)|1073|api ?5[56]0|\bq10\b|reaeq|curve ?eq|frequency|studio ?eq|parametric|fat ?channel|ssl ?(e|g) ?channel/i, 'parametrico'],
    [/shimmer/i, 'reverb', 'shimmer'], [/spring/i, 'reverb', 'spring'], [/plate|emt|\bpl ?140/i, 'reverb', 'plate'], [/chamber|abbey ?road ?chambers/i, 'reverb', 'chamber'],
    [/convol|\bir\b|impulse|altiverb|space ?designer|reverence|open ?air|\bir-?\d/i, 'reverb', 'convolucion'], [/\bhall\b|cathedral|concert/i, 'reverb', 'hall'],
    [/ambien|early ?ref/i, 'reverb', 'ambience'], [/\broom\b|roomworks|drum ?room/i, 'reverb', 'room'],
    [/tape ?(echo|delay)|space ?echo|re-?201|echoplex|echoboy|binson|roland ?ste/i, 'delay', 'tape'], [/memory ?man|dm-?2|analog ?delay|\bbbd\b|carbon ?copy/i, 'delay', 'analogico'],
    [/ping ?pong/i, 'delay', 'pingpong'], [/multi-?tap|ultratap|primal ?tap|\btap ?delay/i, 'delay', 'multitap'], [/doubler|\badt\b|double ?track/i, 'delay', 'doubler'],
    [/dimension|ensemble|\bce-?[12]\b/i, 'chorus', 'dimension'], [/juno|analog ?chorus|tal-?chorus/i, 'chorus', 'analogico'], [/tri-?chorus/i, 'chorus', 'tri'],
    [/uni-?vibe|univibe/i, 'phaser', 'univibe'], [/phase ?90|small ?stone/i, 'phaser', 'cuatro'],
    [/leslie|rotary|rotor/i, 'vibrato', 'rotary'], [/envelope ?filter|mu-?tron/i, 'wah', 'envelope'], [/auto ?wah|auto ?filter/i, 'wah', 'auto'], [/cry ?baby/i, 'wah', 'pedal'],
    [/verb|room|plate|\bhall\b|convol|chamber|spring|blackhole|altiverb|seventh ?heaven|abbey ?road ?(plates|chambers)|space ?designer|open ?air|vintage ?(verb|room|plate)|shimmer|supermassive/i, 'reverb'],
    [/delay|echo|timeless|ultratap|primal ?tap|ping ?pong|tape ?echo/i, 'delay'],
    [/chorus|dimension|ensemble|juno|\bcho\b/i, 'chorus'],
    [/phaser|small ?stone|phase ?90|microphaser|phase-?flanger/i, 'phaser'],
    [/flang/i, 'flanger'],
    [/tremol|x-?trem|auto ?pan|panman/i, 'tremolo'],
    [/vibrato|rotary|leslie|rotor/i, 'vibrato'],
    [/wah|cry ?baby|auto ?filter|envelope ?filter/i, 'wah'],
];
// Nombres de productos que no dicen el proceso en el nombre.
const PROC_PRODUCTS = [
    [/fet ?(cb|ish)|fetish/i, 'compresion', 'fet'], [/vari ?moon|mjuc/i, 'compresion', 'varimu'], [/molotok/i, 'compresion', 'digital'],
    [/peak ?eater|master ?desk/i, 'compresion', 'limitador'], [/pro-?r\b|atmos|epic ?clouds|dear ?vr/i, 'reverb'], [/nasty ?dla|\bdla\b/i, 'delay'],
    [/uber ?mod/i, 'chorus'], [/space ?modulator/i, 'flanger'], [/dyn ?eq|refinement|nova/i, 'eqdinamico'],
    [/clean ?sweep|simplon|fab ?filter micro/i, 'fpa'], [/clean ?sweep|simplon|fab ?filter micro/i, 'fpb'],
    [/console|hybrid|bx digital|slick ?eq|pan ?eq/i, 'parametrico'], [/slick ?eq/i, 'tilt'],
];
function procOf(raw) {
    // «bx_dynEQ» → «bx dyn EQ»: así las palabras se reconocen aunque vengan pegadas o con guiones bajos.
    const name = String(raw).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_.]+/g, ' ');
    if (/phase ?plant|synth|serum|kontakt|piano|drummer|keys|\bbass ?dude|\bvital\b|analog ?lab|mellotron|b-3|tuner|meter|correlometer|wave ?shell/i.test(name)) return [];   // instrumentos y medidores
    const found = [];
    for (const [pattern, proc, sub] of PROC_PRODUCTS) {
        if (pattern.test(name) && !found.some(f => f.proc === proc)) found.push({proc, sub: sub || ''});
    }
    for (const [pattern, proc, sub] of PROC_RULES) {
        if (pattern.test(name) && !found.some(f => f.proc === proc)) found.push({proc, sub: sub || ''});
    }
    return found;
}

// Nativos de cada DAW: [nombre, proceso, subtipo]. Vienen con el DAW, no figuran como plugins instalados.
const DAW_NATIVES = {
    'Cubase': [['Frequency', 'parametrico'], ['Frequency (modo dinámico)', 'eqdinamico'], ['StudioEQ', 'parametrico'], ['StudioEQ', 'fpa'], ['StudioEQ', 'fpb'], ['Curve EQ', 'tilt'], ['DJ-EQ', 'shelving'], ['MorphFilter', 'wah'],
        ['Compressor', 'compresion', 'digital'], ['Vintage Compressor', 'compresion', 'fet'], ['Tube Compressor', 'compresion', 'varimu'], ['MultibandCompressor', 'compresion', 'multibanda'], ['Squasher', 'ascendente'],
        ['Limiter', 'compresion', 'limitador'], ['Brickwall Limiter', 'compresion', 'limitador'], ['Maximizer', 'compresion', 'limitador'], ['DeEsser', 'compresion', 'deesser'], ['Expander', 'exp_desc'], ['Gate', 'exp_desc'], ['EnvelopeShaper', 'exp_asc'],
        ['REVerence', 'reverb'], ['RoomWorks', 'reverb'], ['Shimmer', 'reverb'], ['MonoDelay', 'delay'], ['StereoDelay', 'delay'], ['PingPongDelay', 'delay'],
        ['StudioChorus', 'chorus'], ['Chorus', 'chorus'], ['Flanger', 'flanger'], ['Phaser', 'phaser'], ['Tremolo', 'tremolo'], ['AutoPan', 'tremolo'], ['Vibrato', 'vibrato'], ['Rotary', 'vibrato'], ['WahWah', 'wah'], ['Auto Filter', 'wah']],
    'Nuendo': 'Cubase',
    'WaveLab': [['MasterRig · Equalizer', 'parametrico'], ['MasterRig · Compressor', 'compresion', 'digital'], ['MasterRig · Multiband', 'compresion', 'multibanda'], ['MasterRig · Limiter', 'compresion', 'limitador'],
        ['Frequency', 'parametrico'], ['StudioEQ', 'parametrico'], ['Curve EQ', 'tilt'], ['Tube Compressor', 'compresion', 'varimu'], ['Vintage Compressor', 'compresion', 'fet'], ['Brickwall Limiter', 'compresion', 'limitador'],
        ['Maximizer', 'compresion', 'limitador'], ['DeEsser', 'compresion', 'deesser'], ['RoomWorks', 'reverb'], ['REVerence', 'reverb'], ['StereoDelay', 'delay']],
    'REAPER': [['ReaEQ', 'parametrico'], ['ReaEQ', 'shelving'], ['ReaEQ', 'fpa'], ['ReaEQ', 'fpb'], ['ReaComp', 'compresion', 'digital'], ['ReaXcomp', 'compresion', 'multibanda'], ['ReaGate', 'exp_desc'],
        ['JS: Master Limiter', 'compresion', 'limitador'], ['JS: Transient Controller', 'exp_asc'], ['ReaVerb', 'reverb'], ['ReaVerbate', 'reverb'], ['ReaDelay', 'delay'],
        ['JS: Chorus', 'chorus'], ['JS: Flanger', 'flanger'], ['JS: Phaser', 'phaser'], ['JS: Tremolo', 'tremolo'], ['JS: Wah', 'wah']],
    'Studio One': [['Pro EQ', 'parametrico'], ['Pro EQ (bandas dinámicas)', 'eqdinamico'], ['Pro EQ', 'fpa'], ['Pro EQ', 'fpb'], ['Fat Channel · Passive EQ', 'shelving'], ['Autofilter', 'wah'],
        ['Compressor', 'compresion', 'digital'], ['Fat Channel · Tube Comp', 'compresion', 'varimu'], ['Fat Channel · FET Comp', 'compresion', 'fet'], ['Fat Channel · Classic Comp', 'compresion', 'vca'], ['Multiband Dynamics', 'compresion', 'multibanda'],
        ['Tricomp', 'ascendente'], ['Limiter', 'compresion', 'limitador'], ['Expander', 'exp_desc'], ['Gate', 'exp_desc'],
        ['Room Reverb', 'reverb'], ['Mixverb', 'reverb'], ['Open Air (convolución)', 'reverb'], ['Analog Delay', 'delay'], ['Groove Delay', 'delay'], ['Beat Delay', 'delay'],
        ['Chorus', 'chorus'], ['Flanger', 'flanger'], ['Phaser', 'phaser'], ['X-Trem', 'tremolo'], ['Rotor', 'vibrato']],
    'Pro Tools': [['EQ III', 'parametrico'], ['EQ III', 'fpa'], ['EQ III', 'fpb'], ['Pro Compressor', 'compresion', 'digital'], ['BF-76', 'compresion', 'fet'], ['Pro Multiband Dynamics', 'compresion', 'multibanda'],
        ['Pro Limiter', 'compresion', 'limitador'], ['Maxim', 'compresion', 'limitador'], ['Dyn3 De-Esser', 'compresion', 'deesser'], ['Pro Expander', 'exp_desc'], ['Dyn3 Expander/Gate', 'exp_desc'],
        ['D-Verb', 'reverb'], ['Space (convolución)', 'reverb'], ['AIR Reverb', 'reverb'], ['AIR Spring Reverb', 'reverb'], ['Mod Delay III', 'delay'], ['Tape Echo', 'delay'], ['AIR Dynamic Delay', 'delay'],
        ['AIR Multi-Chorus', 'chorus'], ['AIR Ensemble', 'chorus'], ['AIR Flanger', 'flanger'], ['AIR Phaser', 'phaser'], ['AIR Fuzz-Wah', 'wah'], ['AIR Vintage Filter', 'wah']],
    'Ableton Live': [['EQ Eight', 'parametrico'], ['EQ Eight', 'shelving'], ['EQ Eight', 'fpa'], ['EQ Eight', 'fpb'], ['EQ Three', 'shelving'], ['Channel EQ', 'shelving'], ['Auto Filter', 'wah'],
        ['Compressor', 'compresion', 'digital'], ['Glue Compressor', 'compresion', 'vca'], ['Multiband Dynamics', 'compresion', 'multibanda'], ['Multiband Dynamics (OTT)', 'ascendente'], ['Limiter', 'compresion', 'limitador'],
        ['Gate', 'exp_desc'], ['Compressor (modo Expand)', 'exp_desc'], ['Drum Buss', 'exp_asc'],
        ['Reverb', 'reverb'], ['Hybrid Reverb', 'reverb'], ['Delay', 'delay'], ['Echo', 'delay'], ['Filter Delay', 'delay'],
        ['Chorus-Ensemble', 'chorus'], ['Phaser-Flanger', 'phaser'], ['Phaser-Flanger', 'flanger'], ['Auto Pan', 'tremolo']],
    'FL Studio': [['Fruity Parametric EQ 2', 'parametrico'], ['Fruity Parametric EQ 2', 'fpa'], ['Fruity Parametric EQ 2', 'fpb'], ['Fruity Love Philter', 'wah'],
        ['Fruity Compressor', 'compresion', 'digital'], ['Fruity Limiter', 'compresion', 'limitador'], ['Maximus', 'compresion', 'multibanda'], ['Fruity Multiband Compressor', 'compresion', 'multibanda'], ['Soundgoodizer', 'ascendente'],
        ['Fruity Limiter (modo Gate)', 'exp_desc'], ['Transient Processor', 'exp_asc'],
        ['Fruity Reeverb 2', 'reverb'], ['Fruity Convolver', 'reverb'], ['Fruity Delay 3', 'delay'], ['Fruity Delay Bank', 'delay'],
        ['Fruity Chorus', 'chorus'], ['Vintage Chorus', 'chorus'], ['Fruity Flanger', 'flanger'], ['Fruity Phaser', 'phaser'], ['Vintage Phaser', 'phaser'], ['Fruity Stereo Shaper', 'tremolo']],
    'Logic Pro': [['Channel EQ', 'parametrico'], ['Channel EQ', 'fpa'], ['Channel EQ', 'fpb'], ['Linear Phase EQ', 'parametrico'], ['Vintage Tube EQ', 'shelving'], ['Vintage Console EQ', 'shelving'], ['AutoFilter', 'wah'],
        ['Compressor · Vintage Opto', 'compresion', 'optico'], ['Compressor · Vintage VCA', 'compresion', 'vca'], ['Compressor · Studio VCA', 'compresion', 'vca'], ['Compressor · Vintage FET', 'compresion', 'fet'], ['Compressor · Platinum Digital', 'compresion', 'digital'],
        ['Multipressor', 'compresion', 'multibanda'], ['Adaptive Limiter', 'compresion', 'limitador'], ['Limiter', 'compresion', 'limitador'], ['DeEsser 2', 'compresion', 'deesser'], ['Noise Gate', 'exp_desc'], ['Expander', 'exp_desc'], ['Enveloper', 'exp_asc'],
        ['ChromaVerb', 'reverb'], ['Space Designer (convolución)', 'reverb'], ['SilverVerb', 'reverb'], ['Tape Delay', 'delay'], ['Stereo Delay', 'delay'], ['Delay Designer', 'delay'],
        ['Chorus', 'chorus'], ['Ensemble', 'chorus'], ['Flanger', 'flanger'], ['Phaser', 'phaser'], ['Microphaser', 'phaser'], ['Tremolo', 'tremolo'], ['Rotor Cabinet', 'vibrato'], ['Fuzz-Wah', 'wah']],
};
const dawNatives = daw => { const list = DAW_NATIVES[daw]; return typeof list === 'string' ? DAW_NATIVES[list] : list || []; };
function dawKeyOf(name) {
    const n = String(name || '').toLowerCase();
    return Object.keys(DAW_NATIVES).find(k => n.replace(/\s/g, '').includes(k.toLowerCase().replace(/\s/g, ''))) || '';
}

const prc = {sel: 'parametrico', sub: '', q: '', soloNativos: false, daws: null, instalados: null};
async function prcLoadDaws() {
    if (prc.instalados) return;
    const found = await api('/api/daw/instalados').catch(() => []);
    prc.instalados = [...new Set(found.map(d => dawKeyOf(d.nombre)).filter(Boolean))];
    if (navigator.platform?.startsWith('Mac') && !prc.instalados.includes('Logic Pro')) prc.instalados.push('Logic Pro');   // Logic no se detecta como los demás
    prc.daws = prc.instalados.length ? [...prc.instalados] : Object.keys(DAW_NATIVES).filter(k => typeof DAW_NATIVES[k] !== 'string');
    if (plg.tab === 'proceso') paintPlugins();
}
function prcMatches(proc) {
    const q = prc.q.trim().toLowerCase();
    if (!q) return true;
    const text = [proc.nombre, proc.alias, proc.que, proc.cuando, ...(proc.subtipos || []).map(s => s.nombre + ' ' + s.que)].join(' ').toLowerCase();
    return q.split(/\s+/).every(word => text.includes(word));
}
function plgProcesses() {
    if (!prc.instalados) { prcLoadDaws().catch(report); }
    const visible = PROCESSES.filter(prcMatches);
    if (visible.length && !visible.some(p => p.key === prc.sel)) prc.sel = visible[0].key;
    const proc = PROCESSES.find(p => p.key === prc.sel);
    // Si lo buscado es un subtipo («óptico», «sibilancia»), se abre directamente.
    const words = prc.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const hit = words.length && proc?.subtipos?.find(s => words.every(w => (s.nombre + ' ' + s.que).toLowerCase().includes(w)));
    if (hit) prc.sub = hit.key;
    const installed = plg.data.instalados.map(p => ({p, procs: procOf(p.nombre)})).filter(x => x.procs.length);
    const countFor = key => installed.filter(x => x.procs.some(f => f.proc === key)).length;
    const allDaws = Object.keys(DAW_NATIVES).filter(k => typeof DAW_NATIVES[k] !== 'string');
    return `<p class="muted plg-intro">Elegí qué querés hacer con el sonido y te mostramos qué es, cuándo conviene y con qué lo podés hacer: tus plugins instalados y los que ya trae tu DAW.
        La clasificación sale del nombre del plugin: es orientativa.</p>
      <div class="plg-filters"><input id="prcSearch" placeholder="Buscar un proceso: «óptico», «sibilancia», «aire», «cinta»…" value="${esc(prc.q)}">
        <label class="chk"><input type="checkbox" ${prc.soloNativos ? 'checked' : ''} onchange="prc.soloNativos=this.checked;paintPlugins()"> Solo nativos de DAW</label></div>
      <div class="prc-daws"><span class="muted">Nativos de:</span>${allDaws.map(d => `<button class="prc-daw ${prc.daws?.includes(d) ? 'is-on' : ''}" onclick="prcToggleDaw('${d}')" title="${prc.instalados?.includes(d) ? 'Instalado en esta computadora' : 'No detectado en esta computadora'}">${esc(d)}${prc.instalados?.includes(d) ? ' ●' : ''}</button>`).join('')}</div>
      <div class="prc-layout">
        <nav class="prc-nav">${PROC_GROUPS.map(g => {
            const items = visible.filter(p => p.grupo === g.key);
            return items.length ? `<div class="prc-group"><div class="eyebrow">${esc(g.nombre)}</div>${items.map(p => `<button class="prc-item ${p.key === prc.sel ? 'is-on' : ''}" onclick="prc.sel='${p.key}';prc.sub='';paintPlugins()">
              <span>${esc(p.nombre)}</span><b class="mono">${countFor(p.key) + dawsCount(p.key)}</b></button>`).join('')}</div>` : '';
        }).join('') || '<p class="muted">Ningún proceso coincide con la búsqueda.</p>'}</nav>
        <section class="card prc-detail">${proc ? prcDetail(proc, installed) : ''}</section>
      </div>`;
}
function dawsCount(key) { return (prc.daws || []).reduce((n, d) => n + dawNatives(d).filter(x => x[1] === key).length, 0); }
function prcDetail(proc, installed) {
    const group = PROC_GROUPS.find(g => g.key === proc.grupo);
    const subs = proc.subtipos || [];
    const sub = subs.find(s => s.key === prc.sub);
    // Un mismo plugin en VST3, AAX y VST2 es una sola fila con sus formatos.
    const byName = new Map();
    for (const x of prc.soloNativos ? [] : installed.filter(x => x.procs.some(f => f.proc === proc.key && (!prc.sub || f.sub === prc.sub)))) {
        const key = x.p.nombre.toLowerCase(), seen = byName.get(key);
        if (!seen) byName.set(key, {...x, p: {...x.p, formato: x.p.formato, fabricante: x.p.fabricante}});
        else {
            if (!seen.p.formato.split(' · ').includes(x.p.formato)) seen.p.formato += ' · ' + x.p.formato;
            if (seen.p.fabricante === 'Sin identificar') seen.p.fabricante = x.p.fabricante;
        }
    }
    const mine = [...byName.values()];
    const natives = (prc.daws || []).flatMap(d => dawNatives(d).filter(x => x[1] === proc.key && (!prc.sub || x[2] === prc.sub)).map(x => ({daw: d, nombre: x[0], sub: x[2] || ''})));
    const subName = key => subs.find(s => s.key === key)?.nombre || '';
    return `<div class="eyebrow">${esc(group.nombre)}</div><h2>${esc(proc.nombre)}</h2>
      <p>${esc(proc.que)}</p><p><b>Cuándo usarlo:</b> ${esc(proc.cuando)}</p>${proc.ajustes ? `<p><b>Ajustes de partida:</b> ${esc(proc.ajustes)}</p>` : ''}
      ${proc.key === 'delay' ? prcDelayCalc() : ''}
      ${subs.length ? `<div class="seg prc-subs"><button class="${!prc.sub ? 'is-on' : ''}" onclick="prc.sub='';paintPlugins()">Todos</button>${subs.map(s => `<button class="${prc.sub === s.key ? 'is-on' : ''}" onclick="prc.sub='${s.key}';paintPlugins()">${esc(s.nombre)}</button>`).join('')}</div>
        ${sub ? `<div class="prc-subinfo"><p>${esc(sub.que)}</p><p><b>Cuándo:</b> ${esc(sub.cuando)}</p></div>`
          : `<div class="prc-subgrid">${subs.map(s => `<div><b>${esc(s.nombre)}</b><small>${esc(s.que)} ${esc(s.cuando)}</small></div>`).join('')}</div>`}` : ''}
      ${prc.soloNativos ? '' : `<h3>Instalados en esta computadora <span class="muted">${mine.length}</span></h3>
        ${mine.length ? `<div class="prc-list">${mine.map(({p, procs}) => `<div class="prc-row"><span><b>${esc(p.nombre)}</b> <small class="muted">${esc(p.fabricante)} · ${esc(p.formato)}</small></span>
          ${procs.find(f => f.proc === proc.key)?.sub ? `<span class="chip">${esc(subName(procs.find(f => f.proc === proc.key).sub))}</span>` : ''}
          <button class="mk-btn" title="Mostrar en la carpeta" onclick="plgReveal(${esc(JSON.stringify(p.ruta))})">📁</button></div>`).join('')}</div>`
          : '<p class="muted">No encontramos plugins instalados de este tipo por su nombre. Mirá los nativos de tu DAW o la pestaña Sugeridos.</p>'}`}
      <h3>Nativos de tu DAW <span class="muted">${natives.length}</span></h3>
      ${natives.length ? `<div class="prc-list">${natives.map(n => `<div class="prc-row"><span><b>${esc(n.nombre)}</b> <small class="muted">${esc(n.daw)}</small></span>${n.sub ? `<span class="chip">${esc(subName(n.sub))}</span>` : ''}</div>`).join('')}</div>`
        : `<p class="muted">${prc.daws?.length ? 'Los DAW elegidos no traen un plugin de este tipo.' : 'Elegí uno o más DAW arriba.'}</p>`}`;
}
function prcToggleDaw(daw) {
    const list = prc.daws || [];
    prc.daws = list.includes(daw) ? list.filter(d => d !== daw) : [...list, daw];
    paintPlugins();
}
function bindProcesses() {
    const search = $('prcSearch'); if (!search) return;
    search.oninput = event => {
        prc.q = event.target.value;
        const at = event.target.selectionStart;
        paintPlugins();
        const again = $('prcSearch'); again.focus(); again.setSelectionRange(at, at);
    };
}

// Calculadora de delay por tempo: cuánto dura cada figura a un BPM (normal, con puntillo y en tresillo), en ms y en Hz.
// Sirve también para el pre-delay de la reverb y el release de un compresor que «respire» con el tema.
function prcDelayCalc() {
    const bpm = Math.min(300, Math.max(20, Number(prc.bpm) || 120)), beat = 60000 / bpm;
    const figures = [['Redonda', '1/1', 4], ['Blanca', '1/2', 2], ['Negra', '1/4', 1], ['Corchea', '1/8', 0.5], ['Semicorchea', '1/16', 0.25], ['Fusa', '1/32', 0.125], ['Semifusa', '1/64', 0.0625]];
    const n = (v, d) => v.toLocaleString('es-AR', {minimumFractionDigits: d, maximumFractionDigits: d}).replace(/\./g, ' ');
    const cell = ms => `<td class="mono">${n(ms, ms < 100 ? 1 : 0)} ms<small>${n(1000 / ms, 2)} Hz</small></td>`;
    return `<div class="prc-calc card"><div class="prc-calc-head"><h3>Calculadora de delay</h3>
        <label class="fld">Tempo del tema <span><input type="number" min="20" max="300" step="0.1" value="${bpm}" oninput="prc.bpm=this.value;const box=this.closest('.prc-calc');box.outerHTML=prcDelayCalc();document.querySelector('.prc-calc input').focus()"> BPM</span></label>
        <button class="mk-btn" onclick="prcTapTempo()" title="Tocá varias veces al ritmo del tema">Tap tempo</button></div>
      <table class="prc-calc-table"><thead><tr><th>Figura</th><th>Normal</th><th>Con puntillo (×1,5)</th><th>Tresillo (×⅔)</th></tr></thead><tbody>
        ${figures.map(([name, note, beats]) => `<tr><td><b>${name}</b> <small class="muted">${note}</small></td>${cell(beat * beats)}${cell(beat * beats * 1.5)}${cell(beat * beats * 2 / 3)}</tr>`).join('')}</tbody></table>
      <p class="insp-help">Clásicos: corchea con puntillo para voces y guitarras (el eco «galopa»), negra para baladas, semicorchea para ritmo. Pre-delay de reverb: una fusa o una semifusa. Release de compresor a tempo: una corchea o una negra.</p></div>`;
}
function prcTapTempo() {
    const now = performance.now(), taps = (prc.taps || []).filter(t => now - t < 2500);
    taps.push(now); prc.taps = taps;
    if (taps.length >= 2) prc.bpm = (60000 / ((taps.at(-1) - taps[0]) / (taps.length - 1))).toFixed(1);
    const box = document.querySelector('.prc-calc'); if (box) box.outerHTML = prcDelayCalc();
}
