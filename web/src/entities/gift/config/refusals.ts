const en = {
  "Only an active member can use gifts": "Only active members can use gifts.",
  "The quota group must be gemini or claude_gpt":
    "Choose Gemini or Claude and GPT.",
  "Ask for 1 to 25 points": "Ask for 1 to 25 points.",
  "You can't ask yourself for points": "You can’t ask yourself for points.",
  "Ask an active member of the family":
    "{name} is no longer an active member of the family.",
  "This group has no current week":
    "This group has no current week. Its week starts with the first message.",
  "You already have a pending request with this member for this week":
    "You already have a request waiting with {name}.",
  "Say whether you accept or decline":
    "Choose whether to give the points or decline.",
  "This request is not yours to answer": "This request isn’t yours to answer.",
  "This request is already closed": "This request was already closed.",
  "The week of this request is over": "The week of this request is over.",
  "The member who asked is no longer active":
    "{name} is no longer an active member of the family.",
  "You don't have that many points left":
    "You don’t have that many points left.",
  "This request is not yours to cancel": "This request isn’t yours to cancel.",
};

const es: typeof en = {
  "Only an active member can use gifts":
    "Solo los miembros activos pueden usar los regalos.",
  "The quota group must be gemini or claude_gpt":
    "Elige Gemini o Claude y GPT.",
  "Ask for 1 to 25 points": "Pide entre 1 y 25 puntos.",
  "You can't ask yourself for points": "No puedes pedirte puntos a ti.",
  "Ask an active member of the family":
    "{name} ya no es un miembro activo de la familia.",
  "This group has no current week":
    "Este grupo no tiene semana actual. Su semana empieza con el primer mensaje.",
  "You already have a pending request with this member for this week":
    "Ya tienes una solicitud en espera con {name}.",
  "Say whether you accept or decline":
    "Elige si das los puntos o rechazas la solicitud.",
  "This request is not yours to answer":
    "No te corresponde responder esta solicitud.",
  "This request is already closed": "Esta solicitud ya estaba cerrada.",
  "The week of this request is over": "La semana de esta solicitud ya terminó.",
  "The member who asked is no longer active":
    "{name} ya no es un miembro activo de la familia.",
  "You don't have that many points left": "No te quedan tantos puntos.",
  "This request is not yours to cancel":
    "No te corresponde cancelar esta solicitud.",
};

/**
 * Each message of the database's functions, with its text. `{name}` is the other member of the
 * request.
 */
export const refusals = { en, es };
