import type { Article } from './types'

const articles: Article[] = [
  {
    id: 'what-is-a-pdf',
    title: '¿Qué es exactamente un PDF?',
    summary: 'De dónde viene el formato y por qué se ve igual en todas partes.',
    group: 'Lo básico',
    body: `PDF son las siglas en inglés de «formato de documento portátil» (Portable Document Format). Adobe lo presentó en 1993 para resolver un problema sencillo: un documento que se veía bien en un ordenador a menudo se veía mal en otro, porque ese otro ordenador tenía otras fuentes, otra impresora u otra versión del programa.

Un PDF fija la página. En lugar de decir «aquí hay un párrafo, colócalo lo mejor que puedas», viene a decir «dibuja estas letras, con esta fuente, exactamente en estas posiciones de una página exactamente de este tamaño». Por eso un PDF se ve igual en un móvil, en un portátil o en la máquina de una imprenta.

## De quién es

Ya no es de nadie. Adobe publicó la especificación pronto y, en 2008, el PDF pasó a ser una norma internacional abierta, la ISO 32000. La versión actual, PDF 2.0, llegó en 2017. Cualquiera puede crear programas que lean o generen archivos PDF, y por eso tantas aplicaciones pueden hacerlo.

## Qué puede contener un PDF

- Texto, con las fuentes necesarias para dibujarlo
- Imágenes, incluidas páginas escaneadas enteras
- Dibujos y formas
- Campos de formulario que se pueden rellenar
- Enlaces, marcadores y comentarios
- Información sobre el propio documento, como su título y su autor
- Un bloqueo con contraseña, si alguien lo ha añadido

## Algunos tipos de PDF de los que quizá hayas oído hablar

**PDF/A** es una variante más estricta pensada para el archivo a largo plazo, normalizada como ISO 19005. Exige que todo lo necesario para mostrar el documento, como las fuentes, esté dentro del archivo, y no admite cifrado, para que el documento se pueda seguir abriendo dentro de varias décadas.

**Los formularios rellenables** contienen campos en los que se puede escribir. La mayoría usa un sistema que forma parte de la propia norma PDF. Una minoría usa un diseño más antiguo llamado XFA, que más tarde se eliminó de la norma y que muchas aplicaciones, incluida esta, solo admiten en parte.

## La contrapartida

Lo mismo que hace fiable a un PDF hace que sea incómodo modificarlo. Se diseñó para ser una página terminada, no un borrador. El siguiente artículo explica por qué.`,
  },
  {
    id: 'inside-a-pdf',
    title: '¿Por qué cuesta tanto editar un PDF?',
    summary: 'Texto frente a imágenes escaneadas, fuentes incrustadas y la información oculta en un archivo.',
    group: 'Lo básico',
    body: `Si alguna vez has intentado cambiar una palabra en un PDF y has visto que el resto de la línea no se desplazaba para hacerle sitio, ya conoces la forma en que están construidos los PDF.

## El texto se coloca, no fluye

Un procesador de textos guarda párrafos y calcula dónde se cortan las líneas cada vez que editas. Un PDF suele guardar el resultado: pequeños fragmentos de letras, cada uno fijado en una posición exacta. A menudo no hay nada en el archivo que diga «estas líneas son un solo párrafo» o «esto es una tabla». Si cambias una palabra, nada sabe cómo recolocar lo que viene después.

## Las fuentes suelen estar incompletas

Para verse igual en todas partes, un PDF suele llevar sus fuentes dentro. Para que el archivo ocupe poco, a menudo solo lleva las letras que el documento usa de verdad. Así que, aunque pudieras añadir texto nuevo con la fuente original, es posible que la letra que necesitas simplemente no esté en el archivo.

## Algunos PDF no tienen nada de texto

Un documento escaneado es un PDF que contiene una fotografía de cada página. Parece texto, pero para un ordenador es una imagen: no se puede buscar en él, ni seleccionarlo, ni copiar nada.

Universal PDF puede solucionarlo con **Permitir búsquedas (OCR)**. Esta función lee las palabras de la imagen y coloca sobre la página una capa invisible de texto, en las mismas posiciones. La página se ve exactamente igual que antes, pero ahora puedes buscar en ella y seleccionar texto. El reconocimiento nunca es perfecto, así que revisa todo lo que sea importante.

## Los archivos llevan información sobre sí mismos

La mayoría de los PDF incluyen datos como un título, un autor, el programa que creó el archivo y cuándo se creó o se modificó. No se muestran en la página, pero cualquiera que abra las propiedades del documento puede verlos. Universal PDF te permite consultarlos y, al exportar, puedes elegir si conservarlos o eliminarlos.

## Entonces, ¿cómo se edita un PDF?

Sobre todo añadiendo cosas encima en lugar de reescribir lo que hay debajo: cuadros de texto, resaltados, dibujos, firmas y campos de formulario rellenados. Así funciona Universal PDF. Lo que añades se mantiene aparte y editable mientras trabajas, y se integra en las páginas al guardar.`,
  },
  {
    id: 'flattening-and-redaction',
    title: '¿Qué significa «acoplar»?',
    summary: 'Integrar tus cambios en la página, y por qué un recuadro negro no siempre es una censura.',
    group: 'Lo básico',
    body: `«Acoplar» significa integrar algo en la página de modo que ya no se pueda separar ni modificar como un elemento independiente. Hay varios tipos, y conviene saber distinguirlos.

## Acoplar lo que añades

Mientras trabajas en Universal PDF, tus textos, resaltados, dibujos y firmas son elementos independientes que puedes mover o eliminar. Cuando descargas el PDF terminado, se dibujan de forma permanente en las páginas, y los campos de formulario rellenados se convierten en texto normal. Quien abra el archivo descargado los verá como parte del documento, en cualquier aplicación de PDF.

Esto no cambia el documento que tienes abierto. Puedes seguir editándolo y volver a descargarlo.

## Acoplar las páginas como imágenes

En las opciones de exportación avanzada puedes ir más allá y convertir cada página en una imagen. Así nadie podrá seleccionar, copiar, buscar ni editar el texto, lo que puede ser útil en un documento que has firmado. El inconveniente es que el texto deja de ser texto: no se puede buscar en él y los lectores de pantalla no pueden leerlo en voz alta. La copia que descargas queda acoplada; el documento que tienes abierto conserva su texto.

## Por qué un recuadro negro no es una censura

Un error habitual y grave es ocultar texto delicado dibujando un rectángulo negro encima. El texto sigue en el archivo, debajo. A menudo cualquiera puede seleccionarlo, copiarlo o quitar el rectángulo.

La herramienta de censura de Universal PDF funciona de otra manera. Cuando guardas, exportas o envías un documento con censuras, cada página afectada se convierte en una imagen con los recuadros negros fijados en ella, y la página se reconstruye a partir de esa imagen. El texto que había bajo los recuadros se elimina definitivamente de la copia guardada. Como no se puede deshacer, la aplicación te pide confirmación antes de hacerlo.

Algunos consejos prácticos:

- La censura solo elimina lo que cubre el recuadro, así que revisa los bordes de cada uno.
- La información sobre el documento, como su título y su autor, está separada de las páginas. Revísala también antes de compartir un documento censurado.
- Guarda el original sin censurar en un lugar seguro si todavía lo necesitas.`,
  },
  {
    id: 'where-the-work-happens',
    title: 'Dónde se hace el trabajo',
    summary: 'Lo que Universal PDF hace en tu dispositivo y las pocas cosas que pasan por internet.',
    group: 'Cómo funciona',
    body: `Casi todo lo que hace Universal PDF ocurre en tu propio dispositivo. Tu PDF no se sube a ningún sitio para abrirlo, dibujarlo ni guardarlo.

## En tu dispositivo

- **Abrir y mostrar las páginas.** La aplicación lee el archivo y dibuja cada página en tu dispositivo, con PDF.js, de código abierto, de Mozilla.
- **Editar, rellenar formularios y firmar.** Lo que añades, y el archivo terminado que descargas, se crean en tu dispositivo.
- **Permitir búsquedas en escaneados (OCR).** El reconocimiento en sí se ejecuta en tu dispositivo. La primera vez que lo usas, la aplicación descarga el motor de reconocimiento y los datos del idioma, y luego los conserva para no tener que volver a descargarlos.
- **Convertir archivos de Word y OpenDocument.** Un archivo .docx u .odt se convierte en PDF en tu dispositivo. El resultado se vuelve a maquetar, así que no coincidirá exactamente con el diseño del original.
- **Bloquear y desbloquear con contraseña.** Se hace en tu dispositivo. Tu contraseña nunca se envía a ningún sitio.

Puedes comprobarlo tú mismo: cuando la aplicación haya cargado, desconecta internet y sigue trabajando.

## Lo que la aplicación recuerda en este dispositivo

Los archivos abiertos recientemente se guardan en el almacenamiento del propio navegador en este dispositivo, para que vuelvan al recargar la página. Las firmas y los sellos que guardes también se conservan ahí. Si borras los datos del navegador para este sitio, desaparecen. No se nos envían.

## Conservar una copia

La opción **Hacer copia de seguridad** ofrece dos niveles, ambos en tu lado:

1. **Guardar en el navegador.** Automático, y solo en este dispositivo.
2. **Guardar en el ordenador.** Descarga un único archivo de copia de seguridad que contiene el PDF original y tus cambios, que siguen siendo editables. Impórtalo más adelante, en cualquier dispositivo, para seguir donde lo dejaste. El archivo no está cifrado, así que cuídalo igual que el propio PDF.

## Firmar con el móvil

Si decides dibujar tu firma en el móvil, el dibujo viaja del móvil a la aplicación a través de nuestro servidor como un mensaje de corta duración. No se guarda allí. La aplicación solo lo acepta si en el móvil se introduce el PIN que te muestra.

## Lo que la aplicación envía aunque tu PDF no salga de tu dispositivo

En el sitio web y en la aplicación de escritorio puedes iniciar sesión con un Universal ID y, mientras la tengas iniciada, la aplicación registra que se ha abierto, para la página de actividad de tu cuenta. Las aplicaciones para teléfono y la extensión del navegador no tienen inicio de sesión. En el sitio web, la primera vez que abres la aplicación cada día, también suma uno al recuento anónimo de aperturas del día, que se envía tras tu primer clic o pulsación de tecla. Ese recuento solo contiene el nombre de la aplicación y el tipo de plataforma («web» en el sitio): ningún identificador, ninguna cuenta y nada sobre lo que haces. Una marca de «ya contado hoy» se queda en tu dispositivo y nunca se envía. Las aplicaciones para teléfono y ordenador y la extensión del navegador no lo envían. Nada de lo que envía la aplicación incluye información sobre tus archivos. No hay publicidad ni rastreo de terceros.

Universal PDF nunca te pide iniciar sesión para usarlo. Si ya la tienes iniciada, por ejemplo en otra app de UNI·SIM del mismo navegador, el nombre de arriba lo muestra, como «Los PDF de Bradley», y tu cuenta y **Cerrar sesión** están en **Ajustar esta app**. Cerrar sesión allí la cierra en todas las apps de UNI·SIM de ese navegador.

En el sitio web, debajo de los iconos de descarga, también puedes pedir que te avisemos cuando la aplicación de escritorio esté lista. Solo si escribes ahí tu dirección de correo se nos envía, y es lo único que se guarda: recibirás un solo correo cuando la aplicación de escritorio esté lista, y la dirección se borra en los 30 días siguientes, o a los 24 meses si para entonces la aplicación no está lista.`,
  },
  {
    id: 'signing-a-pdf',
    title: 'Firmar un PDF tú mismo',
    summary: 'Qué es una firma colocada en la aplicación, y qué no es.',
    group: 'Cómo funciona',
    body: `Puedes firmar un PDF dibujando tu firma con el ratón, el panel táctil o el dedo, dibujándola en el móvil o importando una imagen de tu firma. Puedes guardar firmas y sellos para reutilizarlos, y añadir debajo tu nombre y la fecha. Nada de esto requiere una cuenta.

Cuando colocas una firma, es una imagen situada en la página. Cuando descargas el PDF, esa imagen se integra en la página como cualquier otro elemento añadido. Todo esto ocurre en tu dispositivo.

## Recuadros de firma

Si preparas un documento para otra persona, puedes colocar un recuadro «Firma aquí» en la página y pedir con él su nombre y la fecha. También puedes exigir que un recuadro se firme a mano en lugar de con una imagen subida. Dibujar en un teléfono cuenta como firma a mano.

Cuando guardas o compartes el PDF, cada recuadro que no hayas firmado se convierte en un campo de firma real, del tipo que entienden otras aplicaciones de PDF. La persona a la que se lo envíes puede firmarlo en Universal PDF, Adobe Acrobat o Reader, o Vista Previa de Apple. Cuando Universal PDF abre un PDF con un campo de firma vacío, nuestro o de otra aplicación, lo muestra como un recuadro que se toca para firmar. Consulta «Enviar un PDF para firmar».

## Qué es este tipo de firma

Es lo que suele llamarse una **firma electrónica**: una marca en un documento que muestra que una persona tenía intención de firmarlo. Muchos países consideran válidas las firmas electrónicas para una amplia variedad de acuerdos cotidianos, y muchas organizaciones las aceptan.

## Qué no es

No es una **firma digital** en sentido técnico. Una firma digital usa un certificado, a menudo emitido por una autoridad de confianza, para sellar el archivo criptográficamente, de modo que la aplicación de PDF pueda detectar cualquier cambio posterior. Universal PDF no añade ese tipo de sello a un archivo que firmas tú mismo.

Esto importa porque la imagen de una firma en un PDF no demuestra, por sí sola, quién la puso ni que el documento no se haya cambiado después. Si necesitas un registro de quién firmó y cuándo, usa una **firma certificada** en el sitio web de Universal PDF o en la aplicación de escritorio, que guarda un registro de actividad en el servidor y una huella de cada versión firmada. Los siguientes artículos explican cómo.

## Una nota sobre la ley

Esto no es asesoramiento jurídico. Que una firma electrónica sea aceptable depende de dónde te encuentres, de qué documento se trate y de lo que acepte la otra parte. Algunos documentos, como ciertas operaciones inmobiliarias, los testamentos o los documentos que deben firmarse ante testigos, suelen tener normas más estrictas. Si un documento es importante, comprueba qué se exige antes de confiar en cualquier firma electrónica.`,
  },
  {
    id: 'send-to-sign',
    title: 'Enviar un PDF para firmar',
    summary: 'Comparte simplemente el archivo o consigue una firma certificada en el sitio web o en la aplicación de escritorio.',
    group: 'Cómo funciona',
    body: `Hay dos formas de pedir a otra persona que firme un PDF. La forma sencilla funciona en todas partes, no requiere cuenta y no sube nada. La forma certificada, en el sitio web y en la aplicación de escritorio, añade un registro de quién firmó y cuándo.

## Enviar para firmar

1. **Indica dónde firmar.** Abre **Firmar**, elige **Solicitar** y coloca un recuadro «Firma aquí» donde deba ir cada firma. Activa antes **Pedir nombre y fecha** para tener campos de nombre y fecha bajo el recuadro, o **Etiqueta «Firme aquí, por favor»** para una etiqueta encima.
2. **Firma tu parte, si tú también firmas.** Toca tu recuadro y fírmalo antes de enviar.
3. **Envíalo.** Elige **Enviar para firmar**. En un teléfono se abre la hoja de compartir, así que puedes enviar el PDF por mensaje, por correo o con cualquier aplicación. En un ordenador el PDF se guarda o se descarga, y tu navegador puede ofrecerte también compartirlo.

Cada recuadro que dejes sin firmar se convierte en un campo de firma real. Quien reciba el archivo puede firmarlo en Universal PDF, en Adobe Acrobat o Reader, o en Vista Previa o Archivos de Apple, y devolvértelo del mismo modo. No necesita una cuenta y nada pasa por nosotros.

## Firma certificada (sitio web y aplicación de escritorio)

Si necesitas una prueba de quién firmó y cuándo, el sitio web de Universal PDF y la aplicación de escritorio ofrecen una firma certificada. Tú necesitas un Universal ID gratuito; quien firma, no. Tu PDF se guarda en línea, el firmante recibe un enlace y ambos recibís un certificado con un registro de actividad. Las aplicaciones para teléfono no la ofrecen.

1. **Indica dónde firmar**, como arriba.
2. **Elige Enviar para firmar y luego Firma certificada.**
3. **Elige quién puede abrirlo.** Cualquiera que tenga el enlace, o solo la persona a la que lo diriges. Consulta «¿Qué seguridad ofrece una firma certificada?» para saber qué cambia esa elección.
4. **Envíalo.** Copia el enlace y envíalo tú mismo, o escribe la dirección de correo de esa persona y nosotros se lo enviamos. Con un enlace abierto, el correo incluye el PDF como adjunto. Con un enlace protegido no, porque el adjunto se saltaría la protección.

## Dos firmantes, en cualquier orden

Una solicitud certificada tiene dos firmantes: tú y la persona a la que se la enviaste. Cada uno recibe su propio enlace y podéis firmar en cualquier orden. Quien firma en segundo lugar trabaja sobre la copia que ya lleva la primera firma. Cuando ambos habéis firmado, la solicitud se completa y los dos recibís un correo con un enlace al certificado.

## El certificado

Cada solicitud certificada tiene una página de certificado. Muestra el documento, la dirección de correo de cada firmante, si cada uno ha firmado y el registro de actividad: cuándo se abrió el documento, qué se añadió, desde qué país llegó la solicitud y una huella del documento en cada paso. Puedes descargar desde ella el PDF firmado final mientras exista la copia guardada. Una solicitud completada se conserva 7 años. Un propietario o administrador de la empresa (en una solicitud sin empresa, quien la envió) puede eliminar antes una solicitud completada; sus copias firmadas se eliminan entonces durante la noche.

## Límites

Los enlaces de firma caducan a los 30 días. Los archivos guardados pueden ocupar hasta 50 MB, y un archivo enviado como adjunto debe ocupar menos de 30 MB.`,
  },
  {
    id: 'page-scrolling',
    title: 'Páginas una debajo de otra o una al lado de otra',
    summary: 'El ajuste Desplazamiento de páginas: una página debajo de otra, o las páginas en fila.',
    group: 'Cómo funciona',
    body: `Universal PDF coloca las páginas de un documento una al lado de otra, en fila, tanto en un ordenador como en un teléfono, y pasas de una página a la siguiente de lado, como cuando se pasan las páginas de un libro: deslizando en un teléfono, o con la rueda del ratón o el panel táctil en un ordenador. Si prefieres desplazarte hacia abajo, puedes ponerlas una debajo de otra.

## Cómo cambiarlo

1. Abre el menú de arriba a la derecha (con un documento abierto se llama **Acciones**), y elige **Ajustar esta app**.
2. En **Desplazamiento de páginas**, elige **Vertical** para tener una página debajo de otra, u **Horizontal** para tenerlas una al lado de otra.

Puedes cambiarlo en la pantalla de inicio, antes de abrir nada, o con un documento ya abierto. Un documento abierto cambia al instante y se queda en la página que estabas leyendo.

## Leer en fila

- **Al abrir un documento**, la página se ajusta a la altura de la ventana, así que se ve entera y no hay nada que desplazar arriba ni abajo. La primera página aparece en el centro de la pantalla.
- **La rueda del ratón** avanza por la fila: gírala hacia abajo para ir a la página siguiente y hacia arriba para volver. Si has ampliado tanto que una página es más alta que la ventana, la rueda primero recorre esa página hacia abajo y luego pasa a la siguiente.
- **Un panel táctil** recorre la fila deslizando de lado, como en cualquier otro sitio.
- **Ir a una página**, desde la lista **Páginas** o desde un enlace del documento, lleva esa página al centro de la pantalla.

Si cambias a Horizontal con un documento ya abierto, este conserva el zoom que tenía. El ajuste a la altura de la ventana se hace al abrir un documento.

## Dónde se guarda

El ajuste se guarda en el almacenamiento de tu navegador, en este dispositivo. Si has iniciado sesión, también se guarda en tu cuenta, así que tus otros dispositivos lo siguen; gana el cambio más reciente. Sin sesión iniciada, se queda en este dispositivo. **Restablecer valores predeterminados**, al pie de Ajustar esta app, lo devuelve a Horizontal y, con la sesión iniciada, tus otros dispositivos también lo siguen.`,
  },
  {
    id: 'select-several',
    title: 'Seleccionar varias anotaciones a la vez',
    summary: 'Dibuja un recuadro alrededor de varias anotaciones y muévelas o elimínalas juntas.',
    group: 'Cómo funciona',
    body: `Puedes seleccionar varias anotaciones a la vez (rectángulos, marcas de verificación, resaltados, texto y demás) y luego moverlas o eliminarlas juntas.

## En un teléfono o una tableta

1. Comprueba que no tienes ninguna herramienta de dibujo activa. En la app para teléfono, toca **Listo** para cerrar **Anotar**, o toca **Rellenar**.
2. Mantén pulsada una parte vacía de la página. Al cabo de un momento aparece un pequeño punto naranja bajo tu dedo. (Si mantienes pulsada una palabra, se selecciona la palabra, con un botón **Copiar** encima.)
3. Sin levantar el dedo, arrastra. Un recuadro lo sigue.
4. Suelta. Quedan seleccionadas todas las anotaciones que toca el recuadro.

Un deslizamiento rápido sigue pasando las páginas, y un toque en una parte vacía de la página borra la selección.

## En un ordenador

Con la herramienta **Seleccionar**, arrastra por una parte vacía de la página. Haz clic en una anotación con Mayús pulsada para añadirla a la selección o quitarla.

## Una vez seleccionadas

- Arrastra cualquiera de ellas para moverlas todas.
- Toca la papelera roja que hay a su lado para eliminarlas todas. **Deshacer** las recupera todas en un solo paso.

En un ordenador, el recuadro deja fuera los trazos de resaltador, para no coger el resaltado que hay bajo el texto que estás enmarcando. Haz clic en un resaltado para seleccionarlo solo. En un teléfono o una tableta, el recuadro también coge los resaltados, porque **Anotar** empieza con el resaltador.`,
  },
  {
    id: 'send-to-sign-security',
    title: '¿Qué seguridad ofrece una firma certificada?',
    summary: 'Qué se cifra, qué puede ver nuestro servidor y cómo funciona el registro de auditoría.',
    group: 'Privacidad y seguridad',
    body: `La firma certificada, que se ofrece en el sitio web de Universal PDF y en la aplicación de escritorio, es la única función en la que tu documento tiene que salir de tu dispositivo: se guarda para que el firmante pueda abrirlo y para que quede un registro. Esto es exactamente lo que implica. Enviar un PDF para firmar sin ella no sube nada; el archivo solo va adonde tú lo envíes.

## El cifrado, en pocas palabras

- **En tránsito:** todo lo que viaja entre la aplicación y nuestro servidor pasa por HTTPS, así que va cifrado por el camino.
- **En reposo:** el documento guardado se conserva en un almacenamiento privado y cifrado que no es de lectura pública.
- **No es de extremo a extremo:** nosotros tenemos las claves de ese almacenamiento, así que nuestros sistemas pueden leer el documento. Es necesario para que el servidor se lo entregue al firmante y calcule la huella de cada versión. Protegerlo es un compromiso sobre cómo gestionamos las cosas, no una garantía matemática. Si eso es importante para un documento concreto, no lo envíes por esta vía.

El correo electrónico es otra cuestión. Si la aplicación envía el PDF como adjunto, será tan privado como el buzón del destinatario y cualquier lugar al que se reenvíe el correo.

## El enlace es la llave

El enlace de cada firmante contiene un código aleatorio largo que en la práctica no se puede adivinar. Cuando se abre, nuestro servidor comprueba el código y, si es válido, le da al navegador una dirección temporal del documento que funciona durante 10 minutos. Los enlaces dejan de funcionar a los 30 días y, una vez que una persona ha firmado, su enlace ya no sirve para volver a firmar.

## Cualquiera con el enlace, o solo el destinatario

Con **Cualquiera con el enlace**, quien tenga el enlace puede abrir el documento y firmarlo. Si se reenvía el correo, quien lo reciba puede firmar.

Con **Solo la persona a la que va dirigido**, el documento no se abre hasta que el visitante demuestra que puede leer la dirección que indicaste:

- El visitante escribe la dirección. Si coincide, se envía un código de 6 dígitos a la que indicaste tú, nunca a lo que haya escrito él.
- El código dura 10 minutos y permite 5 intentos, compartidos con el PIN si lo hay. Se pueden enviar como máximo 5 códigos por enlace, con al menos un minuto entre uno y otro.
- Una vez verificado, tiene 4 horas para leer y firmar.
- También puedes exigir un PIN de 6 dígitos, que la aplicación genera para que lo comuniques por teléfono o por mensaje. Solo se guarda una huella SHA-256 con sal del PIN, y por eso no se te puede volver a mostrar.

## El registro de auditoría

Cada vez que vuelve una copia firmada, nuestro servidor calcula su huella SHA-256 y la anota junto a la huella de la versión a la que sustituye. Si cambia un solo byte del archivo, su huella cambia por completo, así que cualquiera puede comprobar una copia del documento con el certificado. Cada evento se registra con la hora según nuestro servidor, la dirección de correo del firmante, su dirección IP y los datos de su navegador. El certificado público muestra solo el país, nunca la dirección IP completa.

Cualquiera que tenga el enlace de la página del certificado puede verla, así que compártelo con el mismo cuidado que el documento.`,
  },
  {
    id: 'locking-a-pdf',
    title: 'Bloquear un PDF con contraseña',
    summary: 'El cifrado que se usa, por qué la contraseña lo es todo y qué hacer si la olvidas.',
    group: 'Privacidad y seguridad',
    body: `En las opciones de exportación avanzada puedes bloquear un PDF con una contraseña o un PIN. A partir de entonces, cualquiera que abra el archivo necesitará la contraseña para ver su contenido, en cualquier aplicación de PDF compatible con el cifrado PDF moderno.

## Qué hace realmente el bloqueo

Universal PDF usa el cifrado más fuerte que ofrece la norma PDF: **AES-256**, tal como se define en PDF 2.0. El texto, las imágenes y el resto del contenido se sellan con una clave aleatoria de 256 bits creada para ese archivo. Esa clave, a su vez, queda bloqueada con tu contraseña.

El cifrado se hace en tu dispositivo. Tu contraseña nunca se envía a ningún sitio y nosotros nunca la vemos.

## Por qué la contraseña lo es todo

El punto débil no es AES-256. La única forma práctica de entrar en un archivo bien bloqueado es adivinar la contraseña, una y otra vez. PDF 2.0 hace que cada intento sea lento a propósito, lo que ayuda mucho, pero alguien con un equipo potente y tiempo aún puede probar una cantidad enorme de intentos.

Por eso la aplicación te indica aproximadamente cuánto resistiría tu contraseña frente a un atacante decidido, y lo calcula con prudencia a propósito. Un PIN de 4 dígitos cae en un momento. Una frase de contraseña larga, formada por varias palabras sin relación entre sí, puede resistir más de lo que nadie estaría dispuesto a esperar. Ajusta la contraseña a la importancia del documento.

## Lo que no hace

Algunas aplicaciones ofrecen impedir que se imprima o se copie un PDF sin contraseña. Esas restricciones son solo peticiones a la aplicación de lectura y se eliminan con facilidad, así que Universal PDF no las ofrece. Quien tenga la contraseña puede hacer cualquier cosa con el documento.

## Si olvidas la contraseña

Nadie puede recuperarla, tampoco nosotros. No hay forma de restablecerla ni puerta trasera. Guarda tu contraseña en un lugar seguro, o conserva una copia sin bloquear en un sitio protegido.

## Abrir PDF bloqueados

Universal PDF puede abrir PDF bloqueados con AES-256 por otras aplicaciones. Te pide la contraseña y desbloquea el archivo en tu dispositivo. Algunos PDF usan sistemas de cifrado más antiguos que la aplicación no puede abrir; en ese caso, usa la aplicación con la que se bloquearon.

Consejo: las contraseñas formadas por letras de Europa occidental, números y símbolos habituales funcionan de forma fiable en cualquier aplicación de PDF. Algunas aplicaciones tratan de otra manera otros caracteres, como las letras griegas, cirílicas o chinas o los emojis, así que la aplicación te avisa si tu contraseña incluye alguno.`,
  },
]

export default articles
