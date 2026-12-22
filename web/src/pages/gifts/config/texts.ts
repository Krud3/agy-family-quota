const enPoints = (count: number) =>
  `${count} ${count === 1 ? "point" : "points"}`;
const esPoints = (count: number) =>
  `${count} ${count === 1 ? "punto" : "puntos"}`;

const en = {
  title: "Gifts",
  intro:
    "Ask someone for part of their share, in points of the weekly limit. It counts only for the current week, once they accept.",
  waiting: "Waiting for an answer",
  nothingWaiting: "No requests are waiting.",
  asksYou: (name: string, points: number, group: string) =>
    `${name} asks you for ${enPoints(points)} of ${group}`,
  unused: (points: number) => `You have ${enPoints(points)} left unused`,
  youAsked: (name: string, points: number, group: string) =>
    `You asked ${name} for ${enPoints(points)} of ${group}`,
  noAnswer: "No answer yet",
  decline: "Decline",
  give: (points: number) => `Give ${enPoints(points)}`,
  cancel: "Cancel",
  closed: "Closed this week",
  gift: (giver: string, requester: string, points: number, group: string) =>
    `${giver} to ${requester}: ${enPoints(points)} of ${group}`,
  accepted: "Accepted",
  declined: "Declined",
  canceled: "Canceled",
  ask: "Ask for points",
  from: "From",
  group: "Out of",
  points: "Points, from 1 to 25",
  send: "Send the request",
  nobody: "There’s nobody else in the family to ask yet.",
};

const es: typeof en = {
  title: "Regalos",
  intro:
    "Pide a alguien una parte de lo suyo, en puntos del límite semanal. Solo cuenta para la semana actual, cuando lo acepte.",
  waiting: "Esperan respuesta",
  nothingWaiting: "No hay solicitudes en espera.",
  asksYou: (name, points, group) =>
    `${name} te pide ${esPoints(points)} de ${group}`,
  unused: (points) =>
    `Te ${points === 1 ? "queda" : "quedan"} ${esPoints(points)} sin usar`,
  youAsked: (name, points, group) =>
    `Le pediste a ${name} ${esPoints(points)} de ${group}`,
  noAnswer: "Aún no responde",
  decline: "Rechazar",
  give: (points) => `Dar ${esPoints(points)}`,
  cancel: "Cancelar",
  closed: "Cerrados esta semana",
  gift: (giver, requester, points, group) =>
    `${giver} a ${requester}: ${esPoints(points)} de ${group}`,
  accepted: "Aceptado",
  declined: "Rechazado",
  canceled: "Cancelado",
  ask: "Pedir puntos",
  from: "A",
  group: "De",
  points: "Puntos, de 1 a 25",
  send: "Enviar la solicitud",
  nobody: "Todavía no hay nadie más en la familia a quien pedirle.",
};

export const texts = { en, es };
