const en = {
  title: "This month",
  soFar: (month: string) => `${month} so far`,
  previous: "Previous",
  next: "Next",
  empty: "Nobody has used the quota yet.",
  verdict: {
    move_up: "A bigger plan would fit you better",
    stay: "The plan is the right size",
    move_down: "A smaller plan would be enough",
    not_enough_data: "It’s too early to tell",
  },
  movedUp: (group: string, ranOut: number, ended: number) =>
    `${group} ran out in ${ranOut} of the ${ended} weeks that ended this month.`,
  stayed: (group: string, ranOut: number, ended: number) =>
    `${group} ran out in ${ranOut} of the ${ended} ${ended === 1 ? "week that has" : "weeks that have"} ended. With 2, a bigger one would make sense.`,
  noneRanOut: "No group ran out in the weeks that have ended.",
  movedDown: "No week used more than 20% of either group.",
  tooEarly: "It takes two finished weeks of a group.",
  whoUsed: "Who used the quota",
  most: "used the most",
  least: "used the least",
  used: (name: string, part: string) => `${name}: ${part}`,
  pointsGifted: "Points gifted",
  member: "Member",
  gave: "Gave",
  received: "Received",
  ranOut: "Weeks that ran out",
  outOf: (ranOut: number, ended: number) => `${ranOut} of ${ended}`,
};

const es: typeof en = {
  title: "Este mes",
  soFar: (month) => `${month} hasta hoy`,
  previous: "Anterior",
  next: "Siguiente",
  empty: "Nadie ha usado la cuota todavía.",
  verdict: {
    move_up: "Les conviene un plan más grande",
    stay: "El plan es del tamaño correcto",
    move_down: "Les bastaría un plan más pequeño",
    not_enough_data: "Aún es pronto para saberlo",
  },
  movedUp: (group, ranOut, ended) =>
    `${group} se agotó en ${ranOut} de las ${ended} semanas que terminaron este mes.`,
  stayed: (group, ranOut, ended) =>
    `${group} se agotó en ${ranOut} de ${ended === 1 ? "1 semana que ha terminado" : `las ${ended} semanas que han terminado`}. Con 2 convendría uno más grande.`,
  noneRanOut: "Ningún grupo se agotó en las semanas que han terminado.",
  movedDown: "Ninguna semana usó más del 20% de ningún grupo.",
  tooEarly: "Hacen falta dos semanas terminadas de un grupo.",
  whoUsed: "Quién usó la cuota",
  most: "quien más usó",
  least: "quien menos usó",
  used: (name, part) => `${name}: ${part}`,
  pointsGifted: "Puntos regalados",
  member: "Miembro",
  gave: "Dio",
  received: "Recibió",
  ranOut: "Semanas en que se agotó",
  outOf: (ranOut, ended) => `${ranOut} de ${ended}`,
};

export const texts = { en, es };
