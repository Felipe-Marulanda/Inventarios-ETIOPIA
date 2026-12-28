export function authErrorMessage(error: unknown) {
  const message =
    error instanceof Error ? error.message.toLocaleLowerCase("es") : "";

  if (message.includes("invalid login credentials")) {
    return "El correo o la contraseña no son correctos.";
  }
  if (message.includes("not enabled") || message.includes("disabled")) {
    return "La verificación en dos pasos no está habilitada. Contacta al administrador.";
  }
  if (message.includes("rate limit") || message.includes("too many")) {
    return "Hubo demasiados intentos. Espera un momento antes de volver a intentar.";
  }
  if (
    message.includes("otp") ||
    message.includes("factor") ||
    message.includes("challenge") ||
    message.includes("verification code")
  ) {
    return "El código no es válido o venció. Revisa tu aplicación de autenticación e inténtalo de nuevo.";
  }

  return "No fue posible completar el ingreso. Revisa tus datos y vuelve a intentar.";
}
