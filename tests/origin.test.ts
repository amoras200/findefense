import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { requestOrigin } from "../src/server/origin";

describe("requestOrigin", () => {
  beforeEach(() => {
    delete process.env.APP_URL;
  });

  afterEach(() => {
    delete process.env.APP_URL;
  });

  it("usa APP_URL quando configurado", () => {
    process.env.APP_URL = "https://financas.example.com/";
    const req = new Request("http://internal:3000/api/invites");
    expect(requestOrigin(req)).toBe("https://financas.example.com");
  });

  it("usa headers de proxy quando APP_URL não existe", () => {
    const req = new Request("http://internal:3000/api/invites", {
      headers: {
        "x-forwarded-host": "findefense.onrender.com",
        "x-forwarded-proto": "https",
      },
    });
    expect(requestOrigin(req)).toBe("https://findefense.onrender.com");
  });

  it("cai para a URL da requisição", () => {
    const req = new Request("http://localhost:3000/api/invites");
    expect(requestOrigin(req)).toBe("http://localhost:3000");
  });
});
