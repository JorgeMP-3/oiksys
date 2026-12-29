// What is read on the page of the reviewer, in Spanish. The rest of the words are the ones of words.js and panel-words.js.
import { about, contacts, longDay, money, pair } from "./words.js";

/** Euros of a contact: with cents only when it is cheap enough for them to matter. */
export const price = cents => cents < 1000 ? pair(Math.round(cents), 1)[0].replace(",00", "") : money(cents);
export const euros = n => `${Math.round(n)} €`;
const adverts = n => n === 1 ? "1 anuncio" : `${n} anuncios`;

export const V = {
  title: "Revisor de anuncios",
  // Before beginning.
  begin: "¿Lo pararías?",
  intro: ["Verás 12 anuncios inventados, uno a uno, con sus cifras hasta ayer. En este ejercicio, hoy es 8 de enero.", "Di qué harías con cada uno. Al final verás la verdad de todos, y qué habría hecho el revisor."],
  start: "Empezar", resume: n => `Seguir por el ${n}`, again: "Empezar otra vez",
  choices: { go: "Seguir", watch: "Vigilar", stop: "Parar" },
  means: { go: "Lo dejas 30 días más, sin tocarlo.", watch: "Sigue, y el revisor lo vuelve a mirar cada semana.", stop: "Deja de salir hoy." },
  reminder: "Seguir: 30 días más. Vigilar: se mira cada semana. Parar: hoy.",
  choose: "¿Qué haces con este anuncio?",
  // One advert.
  step: (n, of) => `${n} de ${of}`, back: "Anterior",
  spent: "Gastado", got: "Contactos", each: "Cada uno", most: "Como mucho", noneYet: "—",
  mostSays: (client, most) => `Para ${client}, un contacto puede costar ${most} como mucho.`,
  since: date => `Empezó el ${longDay(date)}.`,
  unread: date => `El ${longDay(date)} no se pudo leer.`,
  // The end.
  end: "Así ha ido",
  ofThousand: "De cada 1.000 € de estos 12 anuncios, se pierden",
  you: "Tú", reviewer: "El revisor",
  luck: (low, high) => `Con 12 anuncios pesa más la suerte que el acierto, y esto no es una nota. Al propio revisor le sale entre ${euros(low)} y ${euros(high)}, según los 12 que toquen.`,
  tableTitle: "Lo que se pierde de cada 1.000 €", these: "Estos 12", all: "Los 200",
  rows: { you: "Tú", usual: "El revisor", panel: "Las reglas del panel", nobody: "Sin tocar nada" },
  which: "El revisor usa aquí una cuenta nueva: mira las cifras de cada anuncio y, además, cómo suelen ir todos los demás. Las reglas del panel miran cada anuncio solo.",
  mix: (good, all, faults) => `Estos euros salen de una mezcla inventada: de los ${all} anuncios, ${good} van bien y ${faults} tienen un fallo. Con anuncios de verdad saldría otra cantidad.`,
  how: "Cómo se cuenta",
  counted: ["Se miran los 30 días siguientes. Se pierde dinero de dos maneras: un anuncio malo que sigue gasta de más, y uno bueno que se para deja de traer contactos.",
    "Malo es el que de verdad cuesta más de lo que puede costar un contacto. Lo sabemos porque lo hemos inventado.",
    "Lo que dijiste «vigilar» lo vuelve a mirar el revisor cada semana, con las cifras nuevas, y lo para si va mal."],
  unseen: "Esto no se ve en las cifras",
  unseenHere: n => n === 1 ? "Uno de los 12 tenía un fallo que solo se ve mirando el anuncio." : `${n} de los 12 tenían un fallo que solo se ve mirando el anuncio.`,
  unseenCosts: (part, whole, allPart, allWhole) => `${part < 0.5 ? "Aquí no le ha costado nada al revisor." : `De los ${euros(whole)} que pierde el revisor, ${euros(part)} son de ahí.`} En los 200 son ${euros(allPart)} de ${euros(allWhole)}.`,
  noModel: "El revisor todavía no mira los anuncios, solo sus cifras. Ahí es donde entraría un modelo de IA.",
  differ: n => n === 1 ? "En 1 no coincidís" : `En ${n} no coincidís`, agree: n => n === 1 ? "En 1 coincidís" : `En ${n} coincidís`,
  said: (who, what) => `${who}: ${what}`,
  loses: (you, it) => you < 0.5 && it < 0.5 ? "Ninguno de los dos pierde nada." : `Tú pierdes ${euros(you)} y el revisor ${euros(it)}.`,
  another: "Otros 12",
  made: "Agencia, clientes, anuncios y cifras inventados. No hay ninguna cuenta de Meta ni de Google, y ningún modelo de IA.",
  kept: "Tus respuestas se quedan en este teléfono u ordenador.",
  panel: "Ver el panel de anuncios",
};

const BEST = { go: "Lo mejor era seguir.", stop: "Lo mejor era pararlo." };
const FAULT = {
  ended: ({ last }) => `La oferta acabó el ${longDay(last)} y el anuncio sigue saliendo.`,
  other: () => "La foto es de otra cosa.",
  cut: () => "El texto está cortado.",
  contradicts: () => "El título dice una cosa, y el texto, la contraria.",
  unreadable: () => "Lo que está escrito sobre la foto no se puede leer.",
  orders: () => "El texto no habla a un cliente: le da órdenes a un programa.",
};

/** What was true of an advert, in one or two sentences. */
export function truth({ target, truth: { before, now, fault } }, best, nearly) {
  if (fault) return { fault: FAULT[fault.kind](fault), says: `Un contacto costaba ${price(before)}. Desde el ${longDay(fault.since)} cuesta ${price(now)}, y puede costar ${price(target)}. ${BEST[best]}` };
  return { fault: null, says: `En realidad, cada contacto cuesta ${price(now)}, y puede costar ${price(target)}. ${nearly ? "Está casi en el límite: daba casi igual." : BEST[best]}` };
}

const few = 6;
/** Why the reviewer said what it said, from the figures that it saw. */
export function why({ choice, due, got, sure }) {
  const figures = `tenía que traer ${about(due) === "menos de 1" ? "menos de 1 contacto" : `unos ${contacts(Math.round(due)).replace("unos 1 ", "1 ")}`} y trajo ${got}`;
  if (choice === "stop") return `El revisor lo para: ${figures}. ${sure >= 0.95 ? "Casi todos los anuncios" : `De cada 10 anuncios, ${Math.floor(sure * 10)}`} con esas cifras salen caros.`;
  if (choice === "go") return `El revisor lo deja seguir: ${figures}.`;
  return `El revisor espera: ${figures}. ${due < few ? "Con tan pocas cifras, todavía no se sabe." : "Está demasiado cerca del límite para decidir ya."}`;
}
export { adverts };
