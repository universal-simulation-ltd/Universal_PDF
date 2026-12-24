// The app speaks to people informally in German (du) and Spanish (tú):
// decided 2026-12-23, and src/i18n/GLOSSARY.md says the same. This fails when
// formal address (Sie, usted) comes back into the app's own strings, its guides
// or the iPhone app's permission questions and shortcuts.
//
//   npm run test:informal-address
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const DE_FORMAL = /(?<!\p{L})(Sie|Ihr(?:e[mnrs]?)?|Ihnen)(?!\p{L})/gu;
/** What may stand between the start of a sentence and its first word. */
const DE_START = /(?:^|\n|[.!?:]\s+)[-\s\d.*„(>]*$/u;

/**
 * German: a capital Sie / Ihr / Ihnen inside a sentence is always the formal
 * "you". At the start of one it may be she, it, they or their: "Sie" with a
 * singular verb passes ("Sie zeigt ..."), everything else is reported and a
 * real "they" or "their" goes on the allow list.
 */
function formalGerman(text) {
  const found = [];
  for (const m of text.matchAll(DE_FORMAL)) {
    const after = text.slice(m.index + m[0].length);
    const starts = DE_START.test(text.slice(0, m.index));
    const verb = /^\s+(\p{L}+)/u.exec(after)?.[1] ?? "";
    if (starts && m[0] === "Sie" && verb && !/(?:en|ern|eln|sind|tun|beide|alle|selbst|bitte)$/u.test(verb)) continue;
    found.push((m[0] + after).slice(0, 60));
  }
  return found;
}

// The imperatives an app uses, in the usted form. Counted only where a clause
// starts, because in the middle of one they are ordinary subjunctives
// ("para que el remitente lo genere").
const ES_IMPERATIVE =
  "abra|active|actualice|agregue|añada|arrastre|busque|cambie|cierre|coloque|compare|comparta|complete|compruebe|confirme|conserve|consulte|copie|cree|deje|descargue|desmarque|dibuje|edite|elija|elimine|envíe|escanee|escriba|espere|exporte|firme|genere|guarde|haga|indique|ingrese|inicie|introduzca|marque|obtenga|pegue|pida|ponga|proporcione|pruebe|pulse|recargue|revise|seleccione|suba|suelte|tome|toque|use|utilice|vaya|vuelva|reduzca|convierta|combine|incluya|siga|mantenga|apunte|rellene|deslice|gire|mueva|quite|mire|recuerde|restaure|asegúrese|regístrese";
const ES_ENCLITIC =
  "ábra|añáda|bórre|cámbie|colóque|compárta|compruébe|confírme|conviérta|cópie|cuíde|descárgue|desmárque|díga|elíja|elimíne|envíe|escríba|fírme|guárde|hága|impórte|inténte|introdúzca|muéva|pída|pruébe|regenére|revíse|súba|úse";
const ES_YOURS =
  "cuenta|datos|dispositivo|navegador|ordenador|contraseña|empresa|proyectos?|cambios|archivos|PDF|Universal ID|firmas guardadas";
const ES_FORMAL = [
  /(?<!\p{L})usted(?:es)?(?!\p{L})/giu,
  new RegExp(`(?:^|[.,:;!?¡¿(]\\s*|\\*\\*|\\n[-\\s\\d.]*|(?<!\\p{L})(?:ahora|primero|después|luego|favor),?\\s+)(?:${ES_IMPERATIVE})(?!\\p{L})`, "giu"),
  new RegExp(`(?<!\\p{L})(?:${ES_ENCLITIC})(?:l[aeo]s?|me|nos|se)(?!\\p{L})`, "giu"),
  new RegExp(`(?<!\\p{L})sus? (?:${ES_YOURS})(?!\\p{L})`, "giu"),
  /(?:^|[.:;!?]\s+)(?:también )?puede \p{L}+[aei]r(?!\p{L})/giu,
  /¿(?:desea|necesita|quiere|tiene)(?!\p{L})/giu,
];

/**
 * Spanish: "usted", the usted imperatives, "su" with things that are the
 * reader's own, and the usual openings. A lone verb ("cuando guarda") looks
 * the same for he, she and usted, so those still need a reader's eye.
 */
function formalSpanish(text) {
  return ES_FORMAL.flatMap((re) => [...text.matchAll(re)].map((m) => text.slice(m.index, m.index + 60).trim()));
}

/** Formal wording that stays, and formal-looking wording about someone else. */
const ALLOWED = {
  de: [
    // "Sie" / "Ihr" = they, their: the page numbers, guides, metadata and
    // signature requests just mentioned
    "Sie wandern mit",
    "Sie sind in der App",
    "Sie reisen mit der Datei",
    "Sie bleiben auf diesem Gerät",
    "Sie werden nicht an uns gesendet",
    "Ihr Link funktioniert dann nicht mehr",
    "Ihre Links funktionieren dann nicht mehr",
  ],
  es: [
    // printed on the document above a signature box, for whoever signs it
    "Firme aquí, por favor",
    // the locked file's own password, and the signer's browser in the log
    "su contraseña para poder abrirse",
    "su contraseña: ni nosotros ni nadie",
    "su navegador. El certificado público",
  ],
};

/**
 * What the person ASKED to sign reads: the email with the link, the page that
 * checks who they are, and the signing page. They are business contacts, so it
 * is Sie and usted (James, 2026-12-24). The signature pad and the phone page
 * are used by both sides, so those address nobody.
 */
const TO_SIGNER = /^\s*'(?:gate_|request_|offline_|sign_mail_)\w+':/;
const BOTH_SIDES = /^\s*'(?:pad_|mobile_|cert_)\w+':/;
const DE_INFORMAL = /(?<!\p{L})(?:du|dich|dir|dein(?:e[mnrs]?)?|euch|eure?[mnrs]?)(?!\p{L})/iu;
const ES_INFORMAL = /(?<!\p{L})(?:tú|tus?|te|ti|contigo|tienes|puedes|has|estás|quieres|necesitas|sigues)(?!\p{L})/iu;

test("what the signer reads is formal", () => {
  for (const [lang, informal] of [["de", DE_INFORMAL], ["es", ES_INFORMAL]]) {
    const read = ["sign.ts", "lib.ts"].flatMap((f) => readFileSync(join(ROOT, "src/i18n", lang, f), "utf8").split("\n"));
    const shown = read.filter((l) => TO_SIGNER.test(l) || BOTH_SIDES.test(l)).map((l) => l.replaceAll("\\n", " "));
    assert.ok(shown.length > 80, `${lang}: the strings were found`);
    assert.deepEqual(shown.filter((l) => informal.test(l)), []);
  }
  assert.match("Bitte prüfe deine Angaben.", DE_INFORMAL);
  assert.match("Comprueba tus datos.", ES_INFORMAL);
});

/** Everything a file shows, line by line, without its comments. */
function lines(file) {
  return readFileSync(file, "utf8")
    .split("\n").map((line) => (TO_SIGNER.test(line) ? "" : line)).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ""))
    .split("\n")
    .map((line, i) => [
      `${relative(ROOT, file)}:${i + 1}`,
      // the text of `'key': 'text', // note`, of `"key" = "text";`, or a guide's own line
      line
        .replace(/^\s*\/\/.*$/, "")
        .replace(/(['"`],?)\s+\/\/ .*$/, "$1")
        .replace(/^\s*(?:['"].*?['"]|\w+)\s*[:=]\s*(?=['"`])/, "")
        .replace(/^['"`]/, ""),
    ]);
}

function files(lang) {
  const strings = join(ROOT, "src/i18n", lang);
  const ios = join(ROOT, "ios/App/App", `${lang}.lproj`);
  return [
    ...readdirSync(strings).filter((f) => f.endsWith(".ts")).map((f) => join(strings, f)),
    join(ROOT, "src/knowledge", `${lang}.ts`),
    ...(existsSync(ios) ? readdirSync(ios).map((f) => join(ios, f)) : []),
  ];
}

const check = (lang, entries) =>
  entries.flatMap(([where, text]) =>
    (lang === "de" ? formalGerman(text) : formalSpanish(text))
      .filter((hit) => !ALLOWED[lang].some((ok) => hit.startsWith(ok)))
      .map((hit) => `${where}: ${hit}`),
  );

for (const lang of ["de", "es"]) {
  test(`${lang}: the app's strings and guides are informal`, () => {
    const entries = files(lang).flatMap(lines);
    assert.ok(entries.length > 2000, "the files were read");
    assert.deepEqual(check(lang, entries), []);
  });
}

test("catches formal address when it is planted", () => {
  for (const text of [
    "Wählen Sie links einen Abschnitt aus.",
    "Fertig. Sie können die Seite schließen.",
    "Ihre Daten",
    "Ihre Unterschrift",
    "Sie werden gebeten zu unterschreiben.",
    "Fertig. Sie beide erhalten eine Kopie.",
    "Kopie in Ihrem Konto",
    "Wir senden es Ihnen.",
  ]) {
    assert.notDeepEqual(check("de", [["planted", text]]), [], text);
  }
  for (const text of [
    "Seleccione una sección.",
    "No se pudo guardar: inténtelo de nuevo.",
    "Por favor, cree un proyecto",
    "Sus datos",
    "Guardado en su cuenta.",
    "Lo que usted añade",
    "Comprimir PDF: reduzca uno o varios",
    "Para continuar, seleccione una sección.",
    "Puede cerrar esta página.",
    "¿Desea guardar?",
  ]) {
    assert.notDeepEqual(check("es", [["planted", text]]), [], text);
  }
});

test("lets she, they and informal wording through", () => {
  for (const text of ["Wähle links einen Abschnitt aus.", "Sie zeigt das Dokument.", "Wenn sie unterschreibt, ist ihr Name da."]) {
    assert.deepEqual(check("de", [["fine", text]]), [], text);
  }
  for (const text of ["Elige una sección.", "Pide al remitente que lo genere.", "Falta su firma.", "Ábrelo y muévelas."]) {
    assert.deepEqual(check("es", [["fine", text]]), [], text);
  }
});
