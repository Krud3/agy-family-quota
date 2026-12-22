const en = {
  title: "Family quota",
  intro:
    "How much of the shared Antigravity quota each of you uses, against a fair share.",
  google: "Continue with Google",
  notSignedIn: "You weren’t signed in. Try again.",
  outside: "This account isn’t in the family",
  outsideAdvice: (email: string) =>
    `You signed in as ${email}. Ask the family’s owner to add that email, or use another account.`,
  another: "Use another account",
};

const es: typeof en = {
  title: "Cuota familiar",
  intro:
    "Cuánto usa cada uno de la cuota compartida de Antigravity, frente a una parte justa.",
  google: "Continuar con Google",
  notSignedIn: "No se inició la sesión. Intenta de nuevo.",
  outside: "Esta cuenta no está en la familia",
  outsideAdvice: (email) =>
    `Entraste como ${email}. Pide a quien administra la familia que agregue ese correo, o usa otra cuenta.`,
  another: "Usar otra cuenta",
};

export const texts = { en, es };
