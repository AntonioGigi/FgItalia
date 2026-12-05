import { beforeEach, describe, expect, it, vi } from "vitest";

// ——— finti servizi esterni: archivio dati, Brevo e catalogo del sito ———
const archivi = new Map<string, Map<string, unknown>>();
vi.mock("../server/lib/archivio", () => ({
  getStore: ({ name }: { name: string }) => {
    if (!archivi.has(name)) archivi.set(name, new Map());
    const a = archivi.get(name)!;
    return {
      get: async (k: string) => (a.has(k) ? structuredClone(a.get(k)) : null),
      set: async (k: string, v: unknown) => void a.set(k, v),
      setJSON: async (k: string, v: unknown) =>
        void a.set(k, structuredClone(v)),
      delete: async (k: string) => void a.delete(k),
      list: async () => ({ blobs: [...a.keys()].map((key) => ({ key })) }),
    };
  },
}));
const email: { a: string; oggetto: string; html: string }[] = [];
vi.stubGlobal("fetch", async (url: string, opzioni?: RequestInit) => {
  if (url.endsWith("/smtp/email")) {
    const b = JSON.parse(String(opzioni?.body));
    email.push({ a: b.to[0].email, oggetto: b.subject, html: b.htmlContent });
  }
  if (url.endsWith("/api/catalogo.json"))
    return new Response(
      JSON.stringify({
        prodotti: { tecar: { titolo: "Tecar", prezzo: 1000 } },
      }),
      { status: 200 },
    );
  return new Response(JSON.stringify({ id: 1 }), { status: 201 });
});
vi.spyOn(globalThis, "setTimeout").mockImplementation(
  ((fn: () => void) => (fn(), 0)) as unknown as typeof setTimeout,
);

Object.assign(process.env, {
  URL: "https://www.fgitalia.it",
  BREVO_API_KEY: "brevo",
  EMAIL_MITTENTE: "ordini@fgitalia.it",
  ADMIN_PASSWORD: "una-password-lunga",
  SESSION_SECRET: "segreto-di-prova",
});

const { default: gestione } =
  await import("../server/funzioni/gestione-ordini.mts");
const { default: cmsToken } = await import("../server/funzioni/cms-token.mts");
const { creaGettone } = await import("../server/lib/accesso");
const { codice, daBase32, passoAttuale } =
  await import("../server/lib/dueFattori");

let ipN = 0;
const chiama = async (corpo: Record<string, unknown>, gettone?: string) => {
  const r = await gestione(
    new Request("https://www.fgitalia.it/api/gestione-ordini", {
      method: "POST",
      body: JSON.stringify(corpo),
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": `20.0.0.${++ipN % 250}`,
        ...(gettone && { authorization: `Bearer ${gettone}` }),
      },
    }),
  );
  const tipo = r.headers.get("content-type") ?? "";
  return {
    status: r.status,
    dati: tipo.includes("json") ? await r.json() : null,
  };
};
const admin = () => creaGettone("una-password-lunga");

/** Invito, password e verifica in due passaggi: restituisce gettone e codici di recupero */
async function nuovoCollaboratore(
  nome = "Marco",
  indirizzo = "marco@example.com",
) {
  const inv = await chiama(
    { azione: "collaboratore-invita", nome, email: indirizzo },
    admin(),
  );
  expect(inv.status).toBe(200);
  const link = new URL(inv.dati.link).searchParams.get("invito")!;
  const pw = await chiama({
    azione: "invito-password",
    invito: link,
    password: "Fisio-Catania-2026",
  });
  expect(pw.status).toBe(200);
  const att = await chiama({
    azione: "invito-attiva",
    invito: link,
    codice: codice(daBase32(pw.dati.chiave.replace(/\s/g, "")), passoAttuale()),
  });
  expect(att.status).toBe(200);
  return {
    gettone: att.dati.gettone as string,
    codici: att.dati.codici as string[],
    link,
    id: inv.dati.collaboratore.id as string,
  };
}

const preventivo = (sconto: number, extra: Record<string, unknown> = {}) => ({
  azione: "preventivo-salva",
  cliente: { nome: "Studio Rossi", email: "studio@example.com" },
  righe: [{ id: "tecar", titolo: "Tecar", quantita: 1, prezzo: 1000, sconto }],
  ...extra,
});

beforeEach(() => {
  archivi.clear();
  email.length = 0;
});

describe("invito e accesso dei collaboratori", () => {
  it("invito via email, password, 2FA obbligatoria; il link vale una volta sola", async () => {
    const { gettone, codici, link } = await nuovoCollaboratore();
    expect(
      email.some(
        (e) => e.a === "marco@example.com" && e.html.includes("invito="),
      ),
    ).toBe(true);
    expect(codici).toHaveLength(8);
    expect((await chiama({ azione: "chi-sono" }, gettone)).dati).toMatchObject({
      ruolo: "collaboratore",
      nome: "Marco",
      scontoMassimo: 10,
    });
    expect(
      (await chiama({ azione: "invito-leggi", invito: link })).status,
    ).toBe(400);
  });

  it("accesso con email, password e codice; senza codice lo chiede", async () => {
    const { codici } = await nuovoCollaboratore();
    const base = {
      azione: "accedi",
      email: "Marco@Example.com",
      password: "Fisio-Catania-2026",
    };
    expect((await chiama(base)).dati).toEqual({ serveCodice: true });
    expect((await chiama({ ...base, password: "sbagliata-123" })).status).toBe(
      401,
    );
    expect((await chiama({ ...base, codice: "000000" })).status).toBe(401);
    const ok = await chiama({ ...base, codice: codici[0] });
    expect(ok.dati.ruolo).toBe("collaboratore");
    expect((await chiama({ azione: "chi-sono" }, ok.dati.gettone)).status).toBe(
      200,
    );
  });

  it("un collaboratore non entra con la password del titolare né apre il CMS", async () => {
    const { gettone } = await nuovoCollaboratore();
    const r = await cmsToken(
      new Request("https://x/api/cms-token", {
        method: "POST",
        headers: { authorization: `Bearer ${gettone}` },
      }),
    );
    expect(r.status).toBe(401);
  });

  it("disattivato o reinvitato: la sessione aperta si chiude subito", async () => {
    const { gettone, id } = await nuovoCollaboratore();
    await chiama({ azione: "collaboratore-stato", id, attivo: false }, admin());
    expect((await chiama({ azione: "chi-sono" }, gettone)).status).toBe(401);
    await chiama({ azione: "collaboratore-stato", id, attivo: true }, admin());
    expect((await chiama({ azione: "chi-sono" }, gettone)).status).toBe(401);
  });

  it("la sessione di un collaboratore dura 8 ore", async () => {
    const { gettone } = await nuovoCollaboratore();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 8 * 3600_000 + 60_000);
    try {
      expect((await chiama({ azione: "chi-sono" }, gettone)).status).toBe(401);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("permessi dei collaboratori", () => {
  it("le funzioni del titolare rispondono 403", async () => {
    const { gettone } = await nuovoCollaboratore();
    for (const azione of [
      "aggiorna",
      "carica-fattura",
      "copia-sicurezza",
      "sicurezza-stato",
      "preventivo-elimina",
      "collaboratori-elenco",
      "registro-elenco",
      "preventivo-approva",
      "prova-email",
    ])
      expect((await chiama({ azione }, gettone)).status, azione).toBe(403);
    expect((await chiama({ azione: "elenco" }, gettone)).status).toBe(200);
    expect((await chiama({ azione: "messaggi-elenco" }, gettone)).status).toBe(
      200,
    );
    expect(
      (await chiama({ azione: "assistenza-elenco" }, gettone)).status,
    ).toBe(200);
  });

  it("ogni collaboratore vede solo i suoi preventivi, il titolare li vede tutti", async () => {
    const marco = await nuovoCollaboratore();
    const lucia = await nuovoCollaboratore("Lucia", "lucia@example.com");
    const p = (await chiama(preventivo(5), marco.gettone)).dati.preventivo;
    await chiama(preventivo(0), lucia.gettone);
    await chiama(preventivo(0), admin());
    expect(
      (await chiama({ azione: "preventivi-elenco" }, marco.gettone)).dati,
    ).toHaveLength(1);
    expect(
      (await chiama({ azione: "preventivi-elenco" }, admin())).dati,
    ).toHaveLength(3);
    expect(
      (
        await chiama(
          { azione: "preventivo-leggi", numero: p.numero },
          lucia.gettone,
        )
      ).status,
    ).toBe(404);
    expect(
      (await chiama({ ...preventivo(0), numero: p.numero }, lucia.gettone))
        .status,
    ).toBe(404);
    expect(p.creatoDa).toEqual({ id: marco.id, nome: "Marco" });
  });
});

describe("sconto massimo e approvazione", () => {
  it("entro il 10% si scarica subito; oltre serve l’approvazione del titolare", async () => {
    const { gettone } = await nuovoCollaboratore();
    const ok = (await chiama(preventivo(10), gettone)).dati;
    expect(ok.preventivo.stato).toBeUndefined();
    expect(
      (
        await chiama(
          { azione: "preventivo-pdf", numero: ok.preventivo.numero },
          gettone,
        )
      ).status,
    ).toBe(200);

    email.length = 0;
    const alto = (await chiama(preventivo(15, { inviaEmail: true }), gettone))
      .dati;
    expect(alto.preventivo.stato).toBe("da_approvare");
    expect(alto.emailInviata).toBe(false);
    expect(email).toHaveLength(1);
    expect(email[0].oggetto).toMatch(/approva/i);
    const numero = alto.preventivo.numero;
    expect(
      (await chiama({ azione: "preventivo-pdf", numero }, gettone)).status,
    ).toBe(403);

    expect(
      (await chiama({ azione: "preventivo-approva", numero }, admin())).dati
        .stato,
    ).toBe("approvato");
    expect(email.some((e) => e.a === "marco@example.com")).toBe(true);
    expect(
      (await chiama({ azione: "preventivo-pdf", numero }, gettone)).status,
    ).toBe(200);
    // risalvato uguale resta approvato; cambiato serve una nuova approvazione
    expect(
      (await chiama({ ...preventivo(15), numero }, gettone)).dati.preventivo
        .stato,
    ).toBe("approvato");
    expect(
      (await chiama({ ...preventivo(20), numero }, gettone)).dati.preventivo
        .stato,
    ).toBe("da_approvare");
  });

  it("conta anche il prezzo abbassato rispetto al listino del sito", async () => {
    const { gettone } = await nuovoCollaboratore();
    const r = (
      await chiama(
        {
          ...preventivo(0),
          righe: [{ id: "tecar", titolo: "Tecar", quantita: 1, prezzo: 800 }],
        },
        gettone,
      )
    ).dati;
    expect(r.preventivo.stato).toBe("da_approvare");
    expect(r.preventivo.approvazione.scontoRichiesto).toBe(20);
  });

  it("il titolare può cambiare lo sconto massimo", async () => {
    const { gettone } = await nuovoCollaboratore();
    await chiama(
      { azione: "collaboratori-impostazioni", scontoMassimo: 20 },
      admin(),
    );
    expect(
      (await chiama(preventivo(15), gettone)).dati.preventivo.stato,
    ).toBeUndefined();
  });

  it("il collaboratore annulla ma non elimina; tutto finisce nel registro", async () => {
    const { gettone } = await nuovoCollaboratore();
    const numero = (await chiama(preventivo(0), gettone)).dati.preventivo
      .numero;
    expect(
      (await chiama({ azione: "preventivo-elimina", numero }, gettone)).status,
    ).toBe(403);
    expect(
      (await chiama({ azione: "preventivo-annulla", numero }, gettone)).dati
        .stato,
    ).toBe("annullato");
    expect(
      (await chiama({ azione: "preventivo-pdf", numero }, gettone)).status,
    ).toBe(403);
    expect((await chiama({ ...preventivo(0), numero }, gettone)).status).toBe(
      400,
    );
    const registro = (await chiama({ azione: "registro-elenco" }, admin()))
      .dati as { chi: { nome: string }; azione: string }[];
    const azioni = registro
      .filter((v) => v.chi.nome === "Marco")
      .map((v) => v.azione);
    expect(azioni).toEqual(
      expect.arrayContaining([
        `Preventivo ${numero} creato`,
        `Preventivo ${numero} annullato`,
        expect.stringContaining("Accesso attivato"),
      ]),
    );
  });
});
