const points = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

const en = {
  title: "This week",
  headline: (used: string, share: string) =>
    `You’ve used ${used} of Gemini, and your share is ${share}`,
  read: (ago: string) => `Quota last read ${ago}`,
  left: "left for everyone",
  resets: (at: string) => `Resets ${at}`,
  fiveHour: (left: string) => `5-hour limit, shared by all: ${left} left`,
  fiveHourUntil: (left: string, time: string) =>
    `5-hour limit, shared by all: ${left} left until ${time}`,
  unused:
    "Nobody has used this group since its last reset. Its week starts with the first message.",
  unreported: "No machine has reported this group yet.",
  of: (share: string) => `of ${share}`,
  near: "Near their share",
  nearYou: "Near your share",
  reached: "Share used up",
  bar: (name: string, used: string, share: string) =>
    `${name}: used ${used} of a ${share} share`,
  received: (count: number) => `Received ${points(count, "point", "points")}`,
  gave: (count: number) => `Gave ${points(count, "point", "points")}`,
  key: "Each bar is what someone used, and the mark is their share of the week. Going past it blocks nothing.",
};

const es: typeof en = {
  title: "Esta semana",
  headline: (used, share) => `Usaste ${used} de Gemini, y tu parte es ${share}`,
  read: (ago) => `Última lectura de la cuota, ${ago}`,
  left: "disponible para todos",
  resets: (at) => `Se reinicia el ${at}`,
  fiveHour: (left) => `Límite de 5 horas, compartido: queda ${left}`,
  fiveHourUntil: (left, time) =>
    `Límite de 5 horas, compartido: queda ${left} hasta ${time.startsWith("1:") ? "la" : "las"} ${time}`,
  unused:
    "Nadie ha usado este grupo desde su último reinicio. Su semana empieza con el primer mensaje.",
  unreported: "Ningún equipo ha informado este grupo todavía.",
  of: (share) => `de ${share}`,
  near: "Cerca de su parte",
  nearYou: "Cerca de tu parte",
  reached: "Parte agotada",
  bar: (name, used, share) => `${name}: usó ${used} de una parte de ${share}`,
  received: (count) => `Recibió ${points(count, "punto", "puntos")}`,
  gave: (count) => `Dio ${points(count, "punto", "puntos")}`,
  key: "Cada barra es lo que alguien usó, y la marca es su parte de la semana. Pasarse no bloquea nada.",
};

export const texts = { en, es };
