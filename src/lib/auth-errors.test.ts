import { describe, expect, it } from "vitest";
import { authErrorMessage } from "./auth-errors";

describe("authErrorMessage", () => {
  it("muestra mensajes claros para credenciales y códigos inválidos", () => {
    expect(authErrorMessage(new Error("Invalid login credentials"))).toContain(
      "correo o la contraseña",
    );
    expect(authErrorMessage(new Error("Invalid TOTP code"))).toContain(
      "El código no es válido",
    );
    expect(authErrorMessage(new Error("Too many OTP attempts"))).toContain(
      "demasiados intentos",
    );
  });

  it("no expone errores técnicos inesperados", () => {
    expect(authErrorMessage(new Error("internal database detail"))).toBe(
      "No fue posible completar el ingreso. Revisa tus datos y vuelve a intentar.",
    );
    expect(authErrorMessage(new Error("MFA enroll is disabled for TOTP"))).toBe(
      "La verificación en dos pasos no está habilitada. Contacta al administrador.",
    );
  });
});
