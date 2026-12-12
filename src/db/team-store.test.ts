import { describe, expect, it } from "vitest";
import { classifyDriverQuery, emailsMatch, phonesMatch } from "./team-store.js";

describe("поиск водителя", () => {
  it("пустая строка и строка без почты и цифр не ищутся", () => {
    expect(classifyDriverQuery("")).toEqual({ kind: "invalid" });
    expect(classifyDriverQuery("   ")).toEqual({ kind: "invalid" });
    expect(classifyDriverQuery("abc")).toEqual({ kind: "invalid" });
    expect(classifyDriverQuery("---")).toEqual({ kind: "invalid" });
  });

  it("почта сравнивается без регистра, номер только по цифрам, 8 не равна 7", () => {
    expect(classifyDriverQuery("  Maria@Example.com ")).toEqual({
      kind: "email",
      email: "maria@example.com",
    });
    expect(emailsMatch("Maria@Example.com", "  maria@example.com ")).toBe(true);
    expect(emailsMatch("maria@example.com", "other@example.com")).toBe(false);

    expect(classifyDriverQuery("+7 (999) 123-45-67")).toEqual({ kind: "phone" });
    expect(phonesMatch("+7 (999) 123-45-67", "79991234567")).toBe(true);
    expect(phonesMatch("79991234567", "+7 (999) 123-45-67")).toBe(true);
    expect(phonesMatch("+7 (999) 123-45-67", "8 999 123-45-67")).toBe(false);
    expect(phonesMatch("8 999 123-45-67", "89991234567")).toBe(true);
    expect(phonesMatch("8 999 123-45-67", "79991234567")).toBe(false);
    expect(phonesMatch("", "79991234567")).toBe(false);
  });
});
