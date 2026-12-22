const en = {
  app: "Family quota",
  views: "Views",
  tabs: { week: "Week", gifts: "Gifts", month: "Month", devices: "Devices" },
  requestsWaiting: (count: number) =>
    `${count} ${count === 1 ? "request" : "requests"} waiting`,
  signOut: "Sign out",
};

const es: typeof en = {
  app: "Cuota familiar",
  views: "Vistas",
  tabs: { week: "Semana", gifts: "Regalos", month: "Mes", devices: "Equipos" },
  requestsWaiting: (count) =>
    `${count} ${count === 1 ? "solicitud pendiente" : "solicitudes pendientes"}`,
  signOut: "Salir",
};

export const texts = { en, es };
